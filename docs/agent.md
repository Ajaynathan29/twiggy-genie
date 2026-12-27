# Genie chat API

## Setup

Run `npm run db:migrate` against the intended Neon database and start `npm run dev` on localhost port 3000. Set the server variables in [.env.example](../.env.example). Configure BETTER_AUTH_URL to the local origin during development and the canonical HTTPS application origin in production. Every worker needs the same BETTER_AUTH_SECRET. Allow server requests to that origin's /mcp. Redirects are disabled. Never prefix the Google key or auth secret with NEXT_PUBLIC_.

The account model list included the stable identifier `gemini-3.1-flash-lite`. A small AI SDK streaming probe returned a function call. Flash Lite with minimal thinking fits short structured extraction. GEMINI_MODEL overrides the default. The app uses AI SDK generateText with a single required interpret function, a 15-second deadline and one transient retry. The server streams events and grounded text independently of generation. No model prose or private reasoning is forwarded.

## Browser contract

Use a Better Auth session with a completed profile. Send same-origin JSON via fetch. POST /api/chat starts a conversation when conversationId is absent. Use a fresh UUID per deliberate turn and reuse that UUID on a transport retry. Submit one of message or button.

```json
{"clientMessageId":"03acfed0-58af-48e7-b5cf-3303bc62fa8f","message":"Find vegetarian food under ₹300 without peanuts."}
```

Example SSE frames from a search, abbreviated to show framing and timing fields. Each event ends in a blank line. Parse across chunk boundaries. Render labels and text as plain text. Treat money in cards, previews and receipts as integer paise.

```text
event: conversation
data: {"conversationId":"431ff24f-7dde-4b07-9cd4-8057c8ec4e9e"}

event: tool_start
data: {"name":"search_restaurants","description":"Searching restaurants"}

event: tool_end
data: {"name":"search_restaurants","success":true,"durationMs":420,"resultCount":5}

event: text
data: {"text":"Which one would you like?"}

event: done
data: {"toolCalls":1,"model":"gemini-3.1-flash-lite","inputTokens":883,"outputTokens":39,"totalTokens":922,"success":true,"firstResponseMs":2238,"totalMs":3934,"cost":null}

```

| Event | Payload and behavior |
|---|---|
| conversation | Save conversationId for all follow-ups. |
| tool_start, tool_end | Show name, description, measured duration, success, optional count or safe message. Prefer MCP trace timings. |
| recommendations, selection | Render cards in order, then highlight the selected card. Cards carry dishId, restaurant, unitPricePaise, spice, estimatedDeliveryMinutes, extraPaise, extraMinutes and missed preferences. |
| cart | Current validated view_cart output including version, items, limits and totalPaise. |
| clarification | Display question once. The text stream also contains it. |
| preview | Display restaurant, items, quantities, total, ETA, warnings, restrictions, proposed limits and expiry. Server secrets are omitted. |
| approval | Enable controls for kind (limits, purchase, high or cancel), requestId and optional expiresAt. Disable on submission, expiry or a later turn. |
| high_value | Repeat totalPaise and expiresAt with the separate approval control. |
| receipt, tracking | Display orderId and amount or status, events and eligibility for cancellation. |
| text | Append text verbatim. Tool events stream during execution. Result frames and text lines follow persistence. |
| error | Display code, message and recoverable flag. Review current cart and orders before retrying mutations. |
| done | Terminal metrics including success. Missing token fields mean no usage reported. Cost is unavailable. |

Use the public requestId from the current approval frame, for example

```json
{"conversationId":"431ff24f-7dde-4b07-9cd4-8057c8ec4e9e","clientMessageId":"699071ce-7b44-4104-a11f-b9bbd31124d0","button":{"kind":"purchase","requestId":"657084e8-050d-4de1-88f5-37b06460cb5f","approve":true}}
```

GET /api/chat lists the latest 30 owned conversations. GET /api/chat?conversationId=UUID returns up to 30 turns oldest first, state, cards, current order, busy flag and public approval metadata. A missing or foreign conversation returns 404. Before streaming, expect 400 for invalid input, 401 for missing session, 403 for forbidden origin, 409 for missing profile, busy or duplicate, 413 for oversized bodies, 415 for non-JSON and 429 for rate limiting. After streaming starts, check error and done. Cancel through AbortController. Already committed operations survive disconnects.

## Control and safety

IDLE can enter CLARIFYING, RECOMMENDING, CART_EDITING or TRACKING. Persist merged filters, ordered cards, selected dish and restaurant, pending swap, clarification, approval and order reference. Only the latest request, previous state and bounded clarification go to Gemini. Shortcuts handle common follow-ups and Hinglish. The same deterministic commerce services tighten profile and cart restrictions. Extra allergens accumulate. Never promise a kitchen is allergen-free.

search_restaurants with recommend enabled uses the existing negotiation engine. Choices over budget or ETA require a separate proposal. get_menu checks current options, including milder swaps. add_to_cart uses the current version and one replace mutation for swaps. Existing cart limits may require checkout approval even after a conversational preference change. Limit approval on a staged edit previews a proposed purchase and leaves the stored basket unchanged until placement.

LIMIT_APPROVAL_PENDING → AWAITING_CONFIRMATION → optional AWAITING_HIGH_VALUE_CONFIRMATION → ORDER_PLACED. The threshold is strictly above ₹2,000. Each pending state stops. Only exact affirmative text or a matching button advances the pending step. Other turns abandon the old approval. Phase 7 checks ownership, browser channel, expiry, cart version, price and profile. A challenge stays private and bound to its confirmation. TRACKING can enter CANCEL_PENDING with its own separate decision. See [decision 006](decisions/006-agent-orchestration.md).

## Operations and limitations

- Bounds are 1,200 characters, 8 KiB JSON, 20 admitted turns per user per rolling minute, one active turn per conversation, 90-second stale lease and 48-second execution signal. AGENT_MAX_TOOL_CALLS accepts 1–8, default 5. MCP requests have 12-second timeouts and mutations are never automatically retried.
- ERROR abandons consent. Check MISSING_API_KEY, INVALID_CREDENTIALS, MODEL_UNAVAILABLE, PROVIDER_RATE_LIMIT, PROVIDER_TIMEOUT, INVALID_MODEL_OUTPUT, TOOL_TIMEOUT, TOOL_FAILED and STEP_LIMIT. Other provider HTTP errors include status only. Check order history if delivery of a result was interrupted.
- Structured agent_turn logs omit prompts, credentials, arguments and identities. firstResponseMs measures server time to first non-conversation event, including authentication. totalMs includes persistence. Neither measures browser rendering. No price table is configured.
- Usual orders use up to 100 delivered item rows, at least two purchases, frequency counts and observed spending range. Only available items on the first 15 matching menu entries can be suggested. No automatic reorder.
- One action per turn. Natural-language interpretation can miss constraints. Review the displayed restrictions and preview. The allergy vocabulary is limited to the existing seven categories. Responses mix English and Hinglish. No visual client, production verification, retention job or payment integration is included.
- Run `npm run test:agent` for fixtures. With the local server active, `npm run test:agent:live` and `npm run test:agent:live -- --high` use real Gemini and simulated orders. The `--swap` variant uses deterministic text shortcuts with live MCP. Test identities and records remain in the configured database.
