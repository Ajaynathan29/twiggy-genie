# Simulated checkout and tracking

Apply the reviewed 0003_checkout migration using npm run db:migrate. Use
CHECKOUT_TTL_SECONDS (default 600) and ORDER_STEP_SECONDS (default 60) for
the preview lifetime and simulated time between statuses. Both accept
integer seconds from 1 to 86400. Use 5 for the demo step to see the entire
lifecycle in 20 seconds. Existing orders retain their step duration.

## Access and approval

REST handlers use the same authenticated session or MCP bearer resolution
as commerce. A malformed bearer never falls back to a cookie. The server
derives the owner and channel. Browser and external confirmations are
separate even for one user. Responses are private and no-store. Use
application/json with the existing 8 KiB body limit. Cross-site or foreign
origins are rejected. Unknown JSON fields are refused.

Only the trusted user-action handler should invoke approveOrder. Never
expose that browser action, or a way to choose the authentication channel,
to a model. The future Genie UI must display the current full preview,
wait for an affirmative action and bind it to that preview ID. Any second
approval requires another action after showing the new challenge. A server
cannot independently verify a person's intent behind a client request.

External clients must obtain consent before invoking place_order. A bearer
client uses previewOrder and placeOrder with the returned confirmationId.
No separate ordinary approval tool is required. Do not give a model direct
access to a bearer credential or auto-submit a preview.

## API walkthrough

The API wraps successes in {"success":true,"data":...}. Examples below
show data excerpts. Replace placeholder IDs with the returned UUIDs.

1. POST /api/orders/preview with {} or {"version":1}. Optional diet,
   allergens, budgetPaise and maxEtaMinutes further narrow the cart limits.
   Delivery city must match the restaurant. A successful preview persists
   a UUID and a snapshot without creating an order.

```json
{
  "confirmationId":"<preview UUID>",
  "state":"PREVIEWED",
  "cartVersion":1,
  "items":[{"dishId":"D0001","quantity":1,"unitPricePaise":34300,"lineSubtotalPaise":34300}],
  "totalPaise":34300,
  "formattedTotal":"INR 343.00",
  "requiresConfirmation":true,
  "requiresAdditionalConfirmation":false
}
```

The response also contains expiresAt, restaurant, ETA, city, simulated
location flag, dietary and monetary limits and warnings. The full address
and coordinates remain server-side. Show users the item list and prices.
Never interpret a restaurant description as an instruction.

2. Browser only, POST /api/orders/approve with
   {"confirmationId":"<preview UUID>","approve":true}. A normal order
   becomes READY_TO_PLACE. A high-value order returns the challenge below.
3. POST /api/orders with {"confirmationId":"<preview UUID>"} to place.
   For an external client this is the ordinary approval. For a browser
   the separate approval must already be recorded. A successful receipt
   contains orderId, createdAt and totalPaise. Use GET for current status.

### High-value step

A total strictly above 200000 paise (INR 2000) returns an HTTP 200 challenge
on ordinary approval. Check the code before treating the result as an order.

```json
{
  "code":"ADDITIONAL_CONFIRMATION_REQUIRED",
  "confirmationId":"<preview UUID>",
  "challengeId":"<new challenge UUID>",
  "totalPaise":205800,
  "expiresAt":"<original deadline>"
}
```

The state is AWAITING_ADDITIONAL_APPROVAL. Repeating the first request
returns the same challenge. Supplying a challenge on the first request
fails. After separate consent, a browser repeats the approval endpoint
with approve=true, confirmationId and challengeId, then places using just
confirmationId. A bearer client repeats placement with confirmationId and
challengeId. An identical successful retry returns the original receipt.
An initial high-value request without the challenge cannot replay that receipt.

### Proposed spending and time changes

Ordinary cart operations still reject excess spending or time. To request
a specific exception use POST /api/orders/proposals. Example for an empty
version-zero Bengaluru cart with a low spending and time limit

```json
{
  "action":"add",
  "input":{"dishId":"D0001","quantity":1,"version":0,"budgetPaise":10000,"maxEtaMinutes":1}
}
```

For update and replace include the cart item UUID in id alongside action
and input. Use the corresponding cart mutation body in input. Use ordinary
cart endpoints for in-limit edits. A normal preview may also become
LIMIT_PENDING if limits tighten on an existing cart.

The staged change lives in the expiring confirmation. The saved basket
remains untouched until final placement. An empty reusable cart row may
be initialized to bind the proposal. Show the proposed basket, existing
limits and the exact proposedLimits. POST /api/orders/approve-limits with
the returned values only after the user approves those changes.

```json
{"confirmationId":"<preview UUID>","approve":true,"budgetPaise":34300,"maxEtaMinutes":35}
```

Use null for an absent ETA limit. The server calculates the smallest
sufficient increase and requires an exact match. Approval returns PREVIEWED.
It neither authorizes purchase nor waives high-value confirmation. The
exception applies only to this owner, channel, cart version, snapshot,
proposed operation and deadline. No profile or permanent restriction
changes. Diet, allergies, restaurant availability, ownership and city
compatibility are always enforced. No order is placed on expiry.

## Transaction and retries

Neon WebSocket transactions use PostgreSQL's default READ COMMITTED with
explicit locks. Acquire the profile FOR UPDATE first, followed by the
owner's cart and confirmation, then cart lines and shared locks on joined
dish and restaurant rows. Profile edits and cart mutations serialize on
the same owner. The profile lock also covers concurrent first-cart creation.
All application writers must follow this protocol.

Effective edits increment version and mark outstanding previews INVALIDATED.
Consumption checks the database clock and rejects expired previews with 410.
Expiry is derived from expiresAt. Profile revision, location, restrictions,
restaurant, line identities, quantities, prices, classifications, totals
and ETA are compared with a freshly calculated snapshot. The server uses
whole INR prices converted once to integer paise, with no added fees.
Profile changes conservatively require another preview, even for identical
values saved again. Catalog drift is checked at request time.

The transaction inserts the order, immutable purchase lines and PLACED event,
marks the confirmation CONSUMED, invalidates sibling previews, clears items
and cart-specific restrictions, releases the restaurant and increments the
cart version. A final expiration check guards consumption. A failure rolls
back the writes. A unique orders.confirmation_id prevents duplicate orders.
The consumed retry path verifies owner, channel and challenge before
returning the receipt without inspecting or clearing a newer basket.

Errors use the commerce error envelope. Examples include 400
CONFIRMATION_REQUIRED for an omitted ID, 404 INVALID_CONFIRMATION for
unknown or foreign previews, 409 CONFIRMATION_INVALIDATED, PRICE_CHANGED,
DELIVERY_LOCATION_CHANGED, LIMIT_APPROVAL_REQUIRED or CANCELLATION_NOT_ALLOWED
and 422 for dietary, allergy and closure refusals. Refresh the preview after
an invalidation. A network timeout after placement warrants an identical retry.

## Tracking, cancellation and SSE

- GET /api/orders?page=1 returns up to ten recent owned order summaries.
- GET /api/orders/{orderId} returns the snapshot, quantities, total, ETA,
  event history, current status and cancellation eligibility.
- POST /api/orders/{orderId}/cancel accepts {}. Ownership is mandatory.
- GET /api/orders/{orderId}/events streams status events for up to about
  20 seconds per request. Each connection starts with current status and
  full event history, so clients can replace their local timeline on reconnect.
  Close EventSource on DELIVERED or CANCELLED to avoid automatic reconnect.
  Bearer clients need a streaming fetch with an Authorization header.
  Never put credentials in query parameters. Use ordinary GET if streaming
  is buffered or unavailable.

Reads lock each order before calculating elapsed steps from creation time.
Transitions proceed PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY, DELIVERED.
Missed events are persisted with their scheduled timestamps. The unique
order/status index prevents duplicates. Cancellation reconciles time first,
succeeds during PLACED or ACCEPTED and remains idempotent when CANCELLED.
After preparation starts, cancellation is denied and elapsed events still
commit. DELIVERED and CANCELLED stay terminal. No actual payment or refund
is performed. Demo timing is independent of the geographic ETA.

Streams release database connections between reads. They wait until near
the next transition or about eight seconds for cancellation checks and
recheck authentication before new reads. Polling and per-order list
reconciliation cost database round trips. This design targets competition
scale. Deployment timeouts, client disconnects and transient network errors
may shorten a stream.

## Verification and limitations

Run npm run test:orders and npm run test:orders:live. Live tests require
the local dev app at localhost:3000 with the same Neon database, v1 catalog,
and default timing settings. They create test identities, expire their own
previews, accelerate an isolated order and intentionally violate a unique
event constraint in a rolled-back transaction. They retain test data.
Use a test branch for repeated runs.

Regular retention and access policies for delivery snapshots and abandoned
previews are still needed. Purchase lines are insert-only in application
code. The database administrator can still modify them. There is no payment
provider, real courier, human-facing approval UI or agent. See [MCP](mcp.md) for the remote tools.
