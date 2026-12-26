# Twiggy Genie commerce

## Boundaries

Authenticate each call using a Better Auth session or a valid MCP bearer.
An Authorization header takes precedence and fails closed. The REST adapter
checks the origin, limits JSON bodies to 8 KiB and returns private, no-store
responses. The [MCP transport](mcp.md) authenticates each request and passes
only its verified owner ID to catalog, getCart or mutateCart. Never derive the
owner from tool arguments. These services read the current profile themselves.

The catalog query selects explicit restaurant fields and joins dishes by
restaurant ID. Description text never enters ranking, policy or output.
Names and cuisine are display/search data. Dish names can add conservative
vetoes. Text cannot grant permission, change the owner, establish availability
or approve checkout. Treat even projected display strings as untrusted in any
future model context. No language model participates in commerce decisions.

## HTTP contract

Success wraps data in {"success":true,"data":...}. Errors use
{"success":false,"error":{"code":"...","message":"...","retryable":false}}.
Validation returns 400, missing authentication 401, origin rejection 403,
absent records 404, version/restaurant conflicts and missing profiles 409,
policy refusals 422. A stale write requires a fresh GET and user review.

| Method and path | Input | Result |
| --- | --- | --- |
| GET /api/restaurants | query filters | restaurant, matchingDishes and example per group |
| GET /api/restaurants/R001/menu | query filters | restaurant and filtered dish page |
| POST /api/recommendations | JSON filters | EXACT, ALTERNATIVES or NO_SAFE_ALTERNATIVE |
| GET /api/cart | none | cart view, initially version 0 |
| POST /api/cart/items | version, dishId, quantity, optional limits | add or increment |
| PATCH /api/cart/items/{itemId} | version, quantity, optional limits | set absolute quantity |
| PUT /api/cart/items/{itemId} | version, dishId, quantity, optional limits | atomic swap |
| DELETE /api/cart/items/{itemId} | JSON with version | remove owned item |
| DELETE /api/cart | JSON with version | explicitly clear |

Use application/json. Read item UUIDs from items[].id. The dish identifier
is a separate field such as D0001. Quantities are integers from 1 to 99 per
dish. Replacing with an already present dish combines quantities. The oldest
line comes first. Updating quantity retains its creation position. When
conversation context cannot identify an item, ask which item the user means.

### Discovery and menu

Optional filters include city, name (restaurant substring), cuisine (exact),
search (literal substring across name, cuisine and dish), vegetarian, diet,
allergens, minRating (restaurant, 0-5), spice, minSpice, maxSpice (0-5),
budgetPaise, maxPricePaise, maxEtaMinutes, page and pageSize (1-50).
Use comma-separated allergens in query strings and arrays in JSON.
Use availability=open, closed or all and sort=rating, price, eta or name
for GET. Open is the discovery default. Menu defaults to all and exposes
availability even if no dish matches. Closed restaurants cannot be recommended
or added. Sorting uses ascending price, time or name, descending rating,
then restaurant and dish IDs. Filter first, group second, paginate last.
Pages start at one and include total and hasMore. Default page size is 20.

Discovery and recommendations use the profile city unless a city is supplied.
Direct menu lookup uses its original ID. Coordinates always come from the
profile, even for another city. This simulation has no delivery radius or
geofencing. SQL predicates use bound IDs or cities. Literal filtering in
memory is practical for v1, around 500 rows per city and 25 per menu.
Profile and joined catalog reads have constant query count. At larger scale
push more filters into SQL and measure latency and query plans.

Example recommendation request

```json
{"name":"Chaat Hub 1","budgetPaise":25000,"maxEtaMinutes":35}
```

Recommendations always use open restaurants and score ordering. Default
page size is five. Each exact result contains item, score, reasons and
zero limit deltas. Only pass trusted candidate projections to scoring.

## Deterministic policy

| Profile | Veg | Egg | Nonveg |
| --- | --- | --- | --- |
| jain | explicit jain_friendly only | reject | reject |
| veg | accept | reject | reject |
| eggetarian | accept | accept | reject |
| nonveg | accept | accept | accept |

Every acceptance also requires consistent classification and allergen checks.
The more restrictive diet wins. Profile and requested allergens are normalized
with the authentication schema and combined by union. The canonical set is
peanut, tree_nut, gluten, soy, dairy, egg and shellfish. Unknown or malformed
declarations fail closed. Egg classification and explicit ingredient clues
such as prawn, crab, paneer, butter, egg and peanut can veto a dish even
when the list omits them. Conflicting vegetarian and meat labels also block
the dish. These English clues may overblock and cannot infer an entire recipe.
The inspected v1 prawn, egg fried rice and paneer records contained the
expected declarations. Missing-tag cases are exercised with synthetic tests.

Use the wording "No matching allergens declared in the catalogue."
Kitchen cross-contamination and undeclared ingredients cannot be verified.

### Money and ETA

Prices in dishes.price are whole INR. linePrice converts once via
rupeesToPaise. All commerce inputs and totals use integer paise. Subtotal
equals total. No added taxes or fees. Each line and sum is checked for safe
integer range. Spending is capped by the smaller profile and request budget.
Decision fields include remainingPaise, excessPaise and budgetDecision.
All future purchases require confirmation. Only totals strictly above 200000
paise additionally require HIGH_VALUE_RECONFIRMATION_REQUIRED. These flags
never constitute checkout authorization.

Haversine distance uses Earth radius 6371 km. Return distance to three decimal
places but round travel time upward from the full distance times 60 divided by
DELIVERY_SPEED_KMH (default 20, range 1-200). Add the slowest preparation time
once, assuming parallel preparation regardless of quantity and a single trip.
Missing or out-of-range locations fail explicitly. Evaluation locations use
the simulated coordinates in [authentication](authentication.md). The model
does not account for road layout, weather, queue length or live traffic.

### Ranking and negotiation

Eliminate unsafe, unavailable and unrelated candidates before ranking.
The price ceiling is the smaller of the budget and optional unit price cap.
The normalized score uses 25% price headroom, 25% ETA headroom, 30% average
dish and restaurant rating divided by five, 10% cuisine match and 10% spice
match. Headroom is max(0, 1 - value / max(1, ceiling)). ETA defaults to a
90-minute scoring reference without imposing a deadline. Unspecified
preferences contribute equally. Scores round to six decimal places and ties
use original dish IDs.

When there is no exact match, minimize count of user-limit changes, then
relative extra cost plus relative extra minutes, then missed preferences.
Remove choices dominated on cost and time with no better preference fit.
Show one suggestion per violated-limit combination with extraPaise,
extraMinutes, missedPreferences, explanation and approvalRequired. No
suggestion mutates a cart. If no safe candidate remains, return an empty
result with exclusion counts. Neither search nor negotiation relaxes safety.

Search is stateless. Callers must carry explicit restrictions into cart
operations. Optional cart limits are diet, allergens, budgetPaise and
maxEtaMinutes and maxPricePaise. Submitted limits persist and only tighten through subsequent
edits until the cart is empty. Changing a search alone never approves a
limit change. No approval endpoint is implemented in this phase.

## Persistence and concurrency

One reusable cart per user, enforced by a unique foreign key. A nullable
restaurant ID permits switching after explicit clearing or last removal.
The unique cart/dish index prevents duplicate lines. The transaction checks
that every dish belongs to one restaurant. A mismatch returns 409 without
discarding anything. The caller must explicitly clear before switching.

Neon WebSocket transactions lock the user's profile FOR UPDATE for writes
and FOR SHARE for reads. This lock exists even before the first cart row.
Check version under the lock, fetch all required catalog rows in one joined
query with shared locks, evaluate the proposed complete cart and persist
only effective changes. Increment once per change. A failure rolls back the
transaction. Cart reads reprice and revalidate against the latest profile.
An incompatible cart reports eligible=false and issues. Removal and clearing
remain possible. Future checkout must revalidate again under transaction.
All writers must follow the same profile locking protocol.

## Verification

Run npm run test:commerce and npm run test:commerce:live. The latter expects
the v1 seed, default simulation speed and a trusted localhost:3000 dev server.
It creates isolated identities and exercises real requests including a race.
Test rows remain in the database. Use a dedicated test branch for repeated
runs. Also run test:db, test:auth, test:auth:live, db:verify, lint, TypeScript
and the production build. No order placement or AI workflow is included.
