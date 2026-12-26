# Authentication and delivery profiles

## Configuration

Run npm run db:migrate against the intended Neon database before serving traffic.
Keep DATABASE_URL and BETTER_AUTH_SECRET in the server environment. Use an
independent high-entropy secret for each environment. The local secret was
generated once in ignored .env.local. Set BETTER_AUTH_URL to the canonical
origin (http://localhost:3000 in local development, HTTPS in production).
A production server configured for HTTP fails closed. Never use NEXT_PUBLIC_
for credentials. MCP_TOKEN_TTL_SECONDS defaults to 86400 and accepts integer
values from 60 through 2592000. Changing it affects new tokens only.

Use application/json for request bodies, up to 8192 bytes. Unknown body fields
are rejected. Send same-origin browser requests with cookies. Explicit foreign
origins and cross-site fetches are rejected. CLI clients can omit Origin.
Responses use private, no-store. Errors have the shape {"error":{"code":"..."}}.
Invalid data returns 400, missing authorization 401, foreign origins 403,
oversize requests 413, wrong media types 415 and throttled requests 429.
Better Auth may also return 422 for registration failures.

## Browser sessions

The Next.js catch-all allows only four Better Auth operations. Better Auth
owns password hashing, cookie signing and database-backed sessions. Cookies are
HttpOnly and SameSite=Lax with Secure on HTTPS. Sessions have a fixed seven-day
lifetime. Session queries check the database without cookie caching.
The wrapper forwards Set-Cookie and deliberately limits JSON fields.

| Method and path | Input | Success |
| --- | --- | --- |
| POST /api/auth/sign-up/email | name, email, password (12-128 characters) | user with id, name, email and session cookie |
| POST /api/auth/sign-in/email | email, password | same as registration |
| GET /api/auth/get-session | session cookie | user and session.expiresAt, or null |
| POST /api/auth/sign-out | session cookie and {} | {"success":true} |

Use sessionUser(headers) in server code or protectedRoute in route handlers.
The session determines the owner. Bearer credentials cannot manage browser profiles.

## Profile contract

GET /api/profile returns {"profile":null} before creation. PUT /api/profile
creates or fully replaces the caller's record and returns the same envelope
as GET. The profile object contains exactly these fields.

```json
{
  "city": "Chennai",
  "address": "Example street",
  "latitude": 13.08,
  "longitude": 80.27,
  "diet": "eggetarian",
  "allergens": ["peanut", "tree_nut"],
  "default_budget_paise": 50000
}
```

Address (1-500 trimmed characters) and both coordinates must be submitted
together. Latitude is within -90 to 90 and longitude within -180 to 180.
There is no address geocoding or city-boundary verification. Budgets range
from 0 to 2147483647 integer paise. Catalog prices remain whole rupees.

Diets are veg, jain, eggetarian and nonveg. Dish veg_type is a separate
classification. Allergens accept up to 32 entries of up to 64 characters.
The canonical names are gluten, tree_nut, peanut, soy, dairy, egg and shellfish.
Input is trimmed, lowercased and deduplicated. Spaces and hyphens map to
underscores. Peanuts, eggs and tree nuts are singularized. Unknown restrictions
reject the entire request. Empty source lists cannot guarantee food safety.

## Competition flow

POST /api/eval/token requires no cookie or user identifier. Send this JSON.

```json
{"diet":"veg","allergens":["peanut"],"city":"Chennai","budget":500}
```

The only success property is token, a string. Capture it in memory and set
Authorization to the Bearer scheme followed by one space and the returned
value. GET /api/mcp/identity checks the credential and returns userId,
isEvaluation and profile (possibly null for a regular account). It is a
credential check for future MCP integration. There are no MCP tools yet.

Budget is in rupees with at most two decimal places and is converted by
decimal digits to paise. The example stores 50000. Each call uses a new UUID
and reserved @eval.invalid email, without an account password or login session.
A single Neon batch commits the user, profile and digest together. Existing
email addresses and profile data are never used to select an evaluation owner.

These are fixed simulated delivery locations, chosen for repeatable ETA
tests. The evaluation address is null. They are not verified user locations.

| City | Latitude | Longitude |
| --- | ---: | ---: |
| Bengaluru | 12.9716 | 77.5946 |
| Mumbai | 19.076 | 72.8777 |
| Delhi | 28.6139 | 77.209 |
| Hyderabad | 17.385 | 78.4867 |
| Chennai | 13.0827 | 80.2707 |
| Pune | 18.5204 | 73.8567 |

## Regular MCP access and revocation

With a browser session, POST /api/mcp/tokens with {} returns HTTP 201 with
id, token and expiresAt. Save the id for revocation. DELETE /api/mcp/tokens
with {"id":"<issued UUID>"} returns {"revoked":true}. Unknown, foreign and
previously revoked IDs all produce 404. Signing out ends the browser session.
Independently issued MCP credentials remain valid until revoked or expired.

authenticateMcp(headers) must run for each future MCP request. It accepts only
the bearer scheme and queries the SHA-256 digest, mcp scope, revocation and
expiration together with owner and current profile. Only the initial issuance
response contains the random 32-byte base64url credential. Never log headers,
cookies or response bodies containing credentials. Better Auth session storage
is library-managed and distinct from the digest-only MCP table.

## Verification and limitations

Run npm run test:db and npm run test:auth locally. For npm run test:auth:live
use a trusted local dev server on localhost port 3000 with the same Neon
database as the script. It creates two random test accounts and five evaluation
users, expires or revokes its credentials, and retains rows. Prefer a test
branch for repeated runs. Run npm run db:verify to compare the catalog.

Public issuance has one atomic PostgreSQL counter for 240 validated attempts
per database minute across instances. It admits bursts at minute boundaries
and clients share the quota. Invalid requests still consume server resources.
Better Auth's own limiter is process-local. Add trusted edge rate controls,
regular-user token quotas, cleanup of expired evaluation records and monitoring
without sensitive payloads before wider deployment. Email verification, password
recovery and MFA are outside this phase. Restrict public evaluation issuance
after the competition. No authenticated result uses a global cache.
