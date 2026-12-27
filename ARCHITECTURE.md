# Twiggy Genie architecture

Twiggy Genie turns a food request into a reviewable, simulated order. Its primary design goal is to preserve the customer's restrictions and control over purchases even when interpretation fails, the catalogue contains hostile text or two clients edit a cart concurrently.

## System boundaries

The Next.js App Router application hosts the UI, API and MCP endpoint. These entry points share TypeScript commerce modules and one PostgreSQL database. For 120 restaurants and 3,000 dishes this keeps policy changes local and checkout atomic. The extra HTTP call from chat to MCP exercises the same remote contract available to judges.

```mermaid
flowchart LR
  B[Browser] --> UI[React workspace]
  UI --> A[Better Auth and profile routes]
  UI --> C[POST /api/chat]
  UI --> R[Cart and order routes]
  C --> G[Gemini interpretation]
  C --> M[POST /mcp]
  E[External SDK client] --> M
  M --> S[Commerce and safety policy]
  R --> S
  C -->|Browser consent| S
  A --> P[(Neon PostgreSQL)]
  S --> P
  C --> P
  R -->|Order SSE| UI
```

### Components and responsibilities

| Module | Responsibility |
| --- | --- |
| [page.tsx](src/app/page.tsx), [account.tsx](src/app/account.tsx) | Restore a session, collect credentials and edit a profile. |
| [workspace.tsx](src/app/workspace.tsx), [use-chat.ts](src/app/use-chat.ts) | Render the conversation, submit turns, consume the event stream and refresh server state. |
| [commerce.tsx](src/app/commerce.tsx) | Display dish cards, cart, consent controls, history and live tracking. |
| [Chat route](src/app/api/chat/route.ts) | Authenticate, reserve the turn, stream activity, persist the result and close the SDK client. |
| [Orchestrator](src/server/agent/orchestrator.ts) | Resolve choices, tighten filters and dispatch the requested action. |
| [MCP transport](src/server/mcp/transport.ts), [tools](src/server/mcp/tools.ts) | Authenticate requests, validate contracts and map tools to commerce functions. |
| [Policies](src/server/policies/engine.ts), [checkout policy](src/server/commerce/checkout-policy.ts) | Evaluate compatibility, money, proposed exceptions and snapshot consistency. |

## Identity and trust

Better Auth uses the Drizzle adapter and email/password sessions. The [auth route](src/app/api/auth/%5B...all%5D/route.ts) limits operations and strips raw session credentials from JSON. The server uses the configured origin, HttpOnly cookies, secure cookies on HTTPS and explicit origin checks. Profile APIs require a session. Ownership is derived from authentication. A supplied invalid bearer cannot fall back to a valid cookie.

POST /api/eval/token creates an isolated evaluation user and profile with city reference coordinates. Issuance uses a shared database counter. External bearer credentials are opaque and stored by digest with scope, expiry and revocation checks. The chat server signs a 90-second browser-channel credential using [credential.ts](src/server/agent/credential.ts). It connects only to the configured origin and refuses redirects. This distinction prevents an external token from consuming browser approvals.

## Agent and MCP interaction

```mermaid
sequenceDiagram
  actor U as Customer
  participant C as POST /api/chat
  participant DB as PostgreSQL
  participant G as Gemini
  participant M as POST /mcp
  U->>C: Message and clientMessageId
  C->>DB: begin, reserve turn and load owned context
  C-->>U: conversation
  opt No deterministic shortcut
    C->>G: Message, state and clarification
    G-->>C: Typed interpret call
  end
  C-->>U: tool_start
  C->>M: Authenticated SDK search_restaurants
  M->>DB: Read profile and catalogue
  M-->>C: Validated candidates and trace
  C-->>U: tool_end
  C->>DB: finish if lease matches
  C-->>U: recommendations, text and done
```

[interpret](src/server/agent/provider.ts) requests one schema-validated interpretation. The model receives no commerce credentials, restaurant descriptions or purchase function. The server handles common English and Hinglish shortcuts, ordinal references and approval decisions. A named discovery request can search without a prior selection. Ambiguity can produce a clarification. Responses are composed from validated data.

The official SDK uses Streamable HTTP with a request-scoped server, JSON responses and no persistent transport session. Each POST authenticates independently. Strict [schemas](src/server/mcp/schemas.ts) cover tool arguments and results. Clients propagate search restrictions to later actions. The eight tools are listed in the [README](README.md). Browser approval runs separately through [decide](src/server/agent/approval.ts). External clients must collect consent before placement.

### Persistence and recovery

[begin and finish](src/server/agent/conversation.ts) serialize admission with profile and conversation locks. Admission limits each user to 20 recent turns per minute. Duplicate client IDs and concurrent turns conflict. A 90-second active lease prevents overlapping work. Admission clears pending consent in stored context before external I/O. Completion updates only the matching lease. No database transaction spans the model call.

GET /api/chat returns owned history and safe pending metadata. Context stores filters, cards, selection, pending action and order references. [usual](src/server/agent/memory.ts) ranks past restaurants and dishes from up to 100 delivered item rows, requiring two distinct purchases. Current menu safety checks still apply.

A commerce commit may survive a failed chat write or disconnection. Read cart, history and conversation state before another mutation. A stale turn must not replay approval. After a cart version conflict, refresh the cart and review again.

## Data model

The diagram shows key foreign keys from [identity](src/server/db/identity.ts) and [commerce schema](src/server/db/schema.ts). Better Auth also uses verification. The issuance_limit table tracks issuance separately.

```mermaid
erDiagram
  user ||--o{ session : authenticates
  user ||--o{ account : links
  user ||--o| profiles : configures
  user ||--o{ access_tokens : owns
  user ||--o{ conversations : owns
  conversations ||--o{ chat_turns : records
  user ||--o| carts : owns
  restaurants ||--o{ dishes : offers
  restaurants o|--o{ carts : supplies
  carts ||--o{ cart_items : contains
  dishes ||--o{ cart_items : identifies
  carts ||--o{ order_confirmations : reviewed
  user ||--o{ order_confirmations : authorizes
  order_confirmations ||--o| orders : creates
  user ||--o{ orders : owns
  restaurants ||--o{ orders : fulfills
  orders ||--|{ order_items : snapshots
  dishes ||--o{ order_items : identifies
  orders ||--|{ order_events : records
```

## Discovery, pricing and cart concurrency

[discover](src/server/commerce/catalog.ts) uses typed projections excluding descriptions. Availability comes from is_open. The effective policy takes the stricter diet and limits and combines allergen exclusions. Declared ingredients, diet flags and conservative name checks can veto a dish. Jain eligibility also requires a vegetarian dish and a Jain-friendly flag. Kitchen cross-contact remains unknown.

[negotiate](src/server/commerce/recommendations.ts) ranks compatible candidates by price, speed, rating and preferences. It can label compromises when no exact option exists. Explicit dessert searches suppress unrelated cuisine compromises. [Delivery](src/server/commerce/delivery.ts) adds the slowest preparation time to rounded-up travel minutes from great-circle distance and configured speed. This is a simulation.

Catalogue prices are whole INR. The server computes quantities and totals in integer paise. [Cart operations](src/server/commerce/cart.ts) enforce a single restaurant, owner, city and version. Writes acquire database locks and invalidate obsolete previews. A budget or ETA proposal can stage a change without editing the current cart. Limit consent applies only to that checkout. Diet and allergy vetoes cannot be waived this way.

## Checkout and approval

```mermaid
stateDiagram-v2
  [*] --> LIMIT_PENDING: Proposed exception
  [*] --> PREVIEWED: Within limits
  LIMIT_PENDING --> PREVIEWED: Exact limits accepted
  PREVIEWED --> AWAITING_ADDITIONAL_APPROVAL: Above INR 2000 and first approval
  PREVIEWED --> READY_TO_PLACE: Browser approval within threshold
  AWAITING_ADDITIONAL_APPROVAL --> READY_TO_PLACE: Separate browser consent
  READY_TO_PLACE --> CONSUMED: Place
  PREVIEWED --> CONSUMED: External placement within threshold
  AWAITING_ADDITIONAL_APPROVAL --> CONSUMED: External challenge accepted
  LIMIT_PENDING --> INVALIDATED: Cart changed
  PREVIEWED --> INVALIDATED: Cart changed
  READY_TO_PLACE --> INVALIDATED: Cart changed
  AWAITING_ADDITIONAL_APPROVAL --> INVALIDATED: Cart changed
  CONSUMED --> [*]
  INVALIDATED --> [*]
```

[Checkout](src/server/commerce/checkout.ts) locks profile, cart and lines, reads current catalogue rows with shared locks and binds a quote to the owner, channel, version, location, preferences, items and expiry. Preview creates no order. Expiry is a time check. Browser consent requires explicit text or the current button request. Above 200,000 paise a second distinct consent must match the challenge. An external client invokes place_order to assert ordinary consent. The service cannot attest to a human behind that client.

Placement locks the confirmation and rechecks the quote and time. Receipt, item snapshots, initial event, confirmation consumption and cart reset commit together. A unique confirmation reference prevents duplicate purchases. Completed retries return the receipt. See [checkout contracts](docs/checkout.md).

## Simulated fulfillment and streaming

```mermaid
stateDiagram-v2
  [*] --> PLACED
  PLACED --> ACCEPTED
  ACCEPTED --> PREPARING
  PREPARING --> OUT_FOR_DELIVERY
  OUT_FOR_DELIVERY --> DELIVERED
  PLACED --> CANCELLED
  ACCEPTED --> CANCELLED
  CANCELLED --> [*]
  DELIVERED --> [*]
```

[Tracking](src/server/commerce/tracking.ts) reconciles elapsed database time under an order lock on read or cancellation. Each order retains its step duration. Cancellation checks eligibility after reconciliation. No background worker is required. GET /api/orders/{orderId}/events sends status events on changes, rechecks ownership and ends within a roughly 20-second window. The React Tracking component uses EventSource and GET recovery.

Chat uses fetch to consume POST response events. Tool activity can arrive during execution. Cards and text are emitted after persistence, with text split by line. This is application streaming rather than raw model tokens. Consumers must check error and done even after HTTP 200.

## Deployment and operations

```mermaid
flowchart TD
  Browser[Browser] -->|HTTPS| App
  Client[External MCP client] -->|Bearer POST| MCP
  subgraph Vercel
    App[Next.js UI and Node route handlers]
    MCP[Same deployment /mcp]
    App -->|Authenticated HTTPS self-request| MCP
  end
  App -->|Interpretation| Google[Gemini API]
  App --> Neon[(Neon PostgreSQL)]
  MCP --> Neon
  CLI[Local migration and verification scripts] --> Neon
  Eval[Local evaluation CLI] -->|Authenticated chat| App
```

Set BETTER_AUTH_URL to the canonical HTTPS deployment and allow authenticated self-requests. Keep credentials server-side. Apply reviewed Drizzle migrations before traffic. Local evaluation defaults to localhost and can target a configured origin. The deployment diagram shows the remote option.

The chat route sets a 60-second maximum, a 48-second turn signal and a default five-tool cap. The provider shares a 15-second budget across at most two attempts. MCP operations have 12-second timeouts. Retries are limited to extraction. Structured agent_turn logs report timing, usage and tool counts. Private responses disable caching. Profiles, addresses, transcripts and order snapshots persist in PostgreSQL and require retention controls. Keep raw diagnostics outside Git.

### Evaluation and trade-offs

The [evaluation runner](evals/runner.ts) creates fresh identities and sends official messages via real chat. [Validators](evals/validators.ts) compare structured events, catalogue, cart, approvals and history. They share the app policy engine, so common defects remain possible. All 40 cases count toward success. Timings cover completed tasks. Costs use reported tokens only. See [methodology](docs/evaluations.md) and [failure analysis](docs/failure-analysis.md).

City scans and in-memory ranking are reasonable at this size. With larger catalogues, measure query plans and move candidate filtering closer to indexed data. If connection churn or tracking reads dominate, measure pooling and stream fan-out before adding services. Real payments would require independent payment idempotency and durable reconciliation. Public evaluation issuance needs abuse monitoring and test-data expiry before sustained use. [Architecture decisions](docs/decisions/) record the original choices.
