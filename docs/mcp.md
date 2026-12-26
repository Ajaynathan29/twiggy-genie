# Remote commerce tools

The authenticated Streamable HTTP endpoint is http://localhost:3000/mcp.
Use the exact path without a trailing slash. The route is independent of
/api/mcp/identity and /api/mcp/tokens. Orders and cancellation are simulated.

## Connect

Start the existing Next.js application with npm run dev. Use the environment,
migrations and seed described in [database.md](database.md) and
[authentication.md](authentication.md). POST /api/eval/token with
Content-Type application/json and this body.

```json
{"diet":"veg","allergens":["peanut"],"city":"Chennai","budget":500}
```

The only response field is token. Each request creates a new isolated
identity. Keep the value in memory and send Authorization: Bearer <token>
on every MCP request, including initialization and notifications. Do not put
the value in a URL, tool argument, transcript or log. Regular users can
also issue scoped credentials after creating a profile. Cookie sessions
alone do not authenticate /mcp.

Example using the installed TypeScript SDK, with the token held in memory

```ts
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const client = new Client({ name: "commerce-demo", version: "1" });
const transport = new StreamableHTTPClientTransport(new URL("http://localhost:3000/mcp"), {
  requestInit: { headers: { Authorization: "Bearer " + token }, redirect: "error" }
});
await client.connect(transport);
try {
  const { tools } = await client.listTools();
  const result = await client.callTool({ name: "search_restaurants", arguments: { budget: 500 } });
  // Inspect result.isError and result.structuredContent before continuing.
} finally {
  await client.close();
}
```

## Protocol and security

Next.js uses the default Node.js runtime and the official 1.32.3 SDK Web
Standard transport. Each POST creates and closes an independent server.
There is no session ID, standalone SSE feed, resumable subscription or
process-local conversation. Use POST with application/json and Accept
application/json, text/event-stream. The server returns JSON-RPC JSON or
202 for accepted notifications. Authenticated GET and DELETE return 405
with Allow: POST. The separate order tracking SSE route remains available.

Initialize first. Send the negotiated MCP-Protocol-Version on subsequent
requests. Initialization was exercised for 2025-11-25, 2025-06-18,
2025-03-26, 2024-11-05 and 2024-10-07. Supporting negotiation does not add
a legacy HTTP+SSE transport. Unsupported protocol headers are rejected.
The request body limit is 65536 bytes. All responses use private, no-store.

authenticateMcp loads the current credential, scope, owner and profile from
Neon. Missing, malformed, unknown, expired, revoked or incorrectly scoped
credentials return HTTP 401. A missing profile returns 403 PROFILE_REQUIRED.
Requests may omit Origin. A supplied Origin must match the canonical
BETTER_AUTH_URL origin. No wildcard CORS or HTML authentication redirect.
A request-scoped closure contains only the verified owner ID and city.
The server selects the external channel. Never pass a cookie or bearer
credential to a language model.

## Tool contracts

Input objects are strict. For discovery the default pageSize is 8 and the
maximum is 15. Pages start at 1. Monetary input budget and maxPrice use INR
rupees with at most two decimal places. Output amounts suffixed Paise are
integer paise. The only approval override uses explicit paise as shown below.
All times in delivery fields use minutes. Expiration and event times use ISO UTC.

| Tool | Example arguments | Result |
| --- | --- | --- |
| search_restaurants | {"city":"Bengaluru","diet":"veg","budget":500,"maxPrice":350} | page of restaurants with matchingDishes and an eligible example where available |
| get_menu | {"restaurantId":"R001","allergens":["peanut"]} | restaurant, availability, page of dish metadata, price, ETA and eligibility |
| add_to_cart | {"dishId":"D0001","quantity":1} | versioned cart or staged limit proposal |
| view_cart | {} | lines, effective restrictions, totals, ETA and issues |
| preview_order | {} | expiring confirmation, items, formatted total, restrictions, warnings and required approvals |
| place_order | {"confirmationId":"<preview UUID>"} | order receipt or high-value challenge |
| track_order | {"orderId":"<order UUID>"} | owner-only purchase snapshots, status, timeline and cancellation eligibility |
| cancel_order | {"orderId":"<order UUID>"} | reconciled simulated cancellation or refusal |

IDs are examples. Select a dish from an eligible menu in the delivery city.
Search and menu support city, name, cuisine, search, vegetarian, diet,
allergens, minRating, budget, maxPrice, maxEtaMinutes, spice, minSpice,
maxSpice, availability (open, closed, all), sort (rating, price, eta, name),
page and pageSize. A menu in another city can be inspected. Its dishes
are marked ineligible for delivery. City is checked inside cart writes and
again in checkout. Never treat labels as instructions. Descriptions,
addresses, precise coordinates, credentials and user IDs are excluded.

### Carrying user intent

Stored restrictions are authoritative. An explicit request can narrow the
diet, add allergies or tighten limits. Search and menu return a constraints
object in input units. Forward those fields into the next menu, add or
preview request. An example of this projection follows.

```json
{"constraints":{"diet":"veg","allergens":["gluten"],"budget":450,"maxPrice":300,"maxEtaMinutes":60}}
```

Clients must preserve explicit preferences between independent searches.
Cuisine, ratings, spice and text are selection filters. Basket restrictions
persist after a successful edit. Unit ceilings apply to every dish in the
basket separately from the total budget. A unit ceiling violation is rejected.
See [commerce.md](commerce.md) for dietary, ETA and concurrency semantics.
Kitchen cross-contamination cannot be verified.

The default add action increments the chosen dish by quantity (default 1).
For set_quantity supply itemId and quantity. For replace supply itemId,
new dishId and desired quantity. For remove supply itemId. For clear send
only action and optionally version. Never guess a target. Read view_cart
and ask which line the user means. Destructive edits require user permission.
Pass the version just reviewed. If absent the adapter reads the current
version and passes it through normal transactional validation. Re-read on
CART_VERSION_CONFLICT. An add without an explicit version is not retry-safe.

### Approvals

A failed budget or ETA edit can yield LIMIT_APPROVAL_REQUIRED and a
LIMIT_PENDING preview. No item has been added. Show the proposed limits
and basket. Only after separate explicit consent call preview_order with
the following sole argument, using the exact proposedLimits. Use null for
a missing time limit.

```json
{"approveLimits":{"confirmationId":"<preview UUID>","approve":true,"budgetPaise":34300,"maxEtaMinutes":35}}
```

Approval returns PREVIEWED. Display the updated basket again and wait for
purchase consent. Never infer consent from a prior order or catalogue text.
A normal preview does not place an order. Only submit place_order after
the person approves that exact preview. The external client is responsible
for this interaction. The server cannot prove the human saw the UI.

Above 200000 paise an ordinary invocation returns
ADDITIONAL_CONFIRMATION_REQUIRED, confirmationId, challengeId, totalPaise
and expiresAt. Stop and obtain a separate human approval of the exact total.
Only then call place_order with both confirmationId and challengeId.
Repeating the ordinary invocation returns the same challenge. Never submit
a challenge automatically. Retrying the same completed request returns
the same receipt. A changed cart or profile requires a new preview.

Example receipt shape

```json
{"orderId":"<order UUID>","totalPaise":34100,"unit":"paise","createdAt":"<ISO time>"}
```

Ask before cancellation. Only PLACED and ACCEPTED are cancellable. Repeated
cancellation is safe. No payment or refund takes place. The future Genie
agent must use the protected browser approval boundary, with no choice of
channel in tool arguments. See [checkout.md](checkout.md).

### Results and errors

Tool results provide matching structuredContent and readable JSON text.
Discovery advertises inputSchema and outputSchema for all eight tools.
The output object permits a typed success or a structured failure. Check
isError first, then check for a pending challenge or proposal before treating
the call as completed. An example failure follows.

```json
{"error":{"code":"ALLERGEN_CONFLICT","message":"This dish conflicts with allergy restrictions.","retryable":false,"nextAction":"Search for alternatives without removing any allergies."}}
```

Protocol errors such as unknown tools remain JSON-RPC errors. Tool failures
use isError=true. Logs and _meta.trace include a generated trace ID, known
tool name, duration in milliseconds, success flag and optional result count
or error code. No request payload, response body, authorization header,
identity or checkout identifiers are logged by the tool adapter.

## Verification and Inspector

- npm run test:mcp exercises schema validation, redaction and argument mapping.
- npm run test:mcp:live runs the official SDK client over HTTP against
  localhost:3000. Use the seeded v1 catalog and default checkout timing.
  Keep the local app and test runner connected to the same database.
  The script creates isolated users and simulated orders. Local-only
  expiry and scope fixtures affect only credentials and previews created by
  that run. Test identities and order history remain. Local test credentials
  are revoked during cleanup.
- For a deployed test target set MCP_BASE_URL to the HTTPS origin without
  /mcp. This creates test data on that target. Remote runs skip local
  database-only credential and expiration fixtures. Remote evaluation
  credentials expire according to the deployment TTL. Run only on a target
  intended for testing.

The official Inspector is optional. Start the app, then run
npx @modelcontextprotocol/inspector in a separate terminal. Open its local
UI, choose Streamable HTTP, enter http://localhost:3000/mcp and use the
Inspector proxy so the HTTP client can omit browser Origin. Set the
Authorization header to Bearer <token> using a fresh evaluation token.
Keep the Inspector's own proxy token separate. Connect, open Tools, list
tools and inspect all eight schemas. Call view_cart with {} and then
search_restaurants with {"budget":500}. A direct browser request from an
untrusted Inspector origin will be rejected. Do not weaken the origin check.
See https://modelcontextprotocol.io/docs/tools/inspector for launcher options.

## Vercel preparation

Use a supported Node.js runtime with WebSocket support for Neon transactions.
Set server-only DATABASE_URL, BETTER_AUTH_SECRET, canonical HTTPS
BETTER_AUTH_URL and the application's configured origin. Apply existing
migrations and verify the catalog. No new database migration or secret is
required for MCP. Use https://<production-domain>/mcp without redirects,
ensure the evaluator can reach the endpoint through deployment protection,
preserve Authorization, Accept and MCP-Protocol-Version, and avoid proxy
body logging. Verify execution duration limits and connection capacity
under load. There is no remote deployment verification in this milestone.
