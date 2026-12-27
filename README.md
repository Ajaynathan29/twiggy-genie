# Twiggy Genie

Order food in English or Hinglish, compare dishes against a dietary profile and budget, and follow a simulated delivery in chat.

[Live application](https://twiggy-genie-zeta-sepia.vercel.app) · [Authenticated MCP endpoint](https://twiggy-genie-zeta-sepia.vercel.app/mcp) · [Architecture and diagrams](ARCHITECTURE.md) · [Repository](https://github.com/Ajaynathan29/twiggy-genie)

**120 restaurants · 3,000 dishes · 6 cities · 8 MCP tools · 251 automated tests passed**

**Official live evaluation** — 33/40 passed (82.5%), 39/40 completed. [Per-case results](evals/results/latest.md)

Next.js 16 · React · TypeScript · Tailwind CSS · Gemini 3.1 Flash Lite · Vercel AI SDK · MCP TypeScript SDK · Better Auth · Drizzle · Neon PostgreSQL · Vercel

## Live demo and evaluator login

1. Open the [app](https://twiggy-genie-zeta-sepia.vercel.app) and choose **Create account**. Enter a name, a unique test email and a private 12–128 character password. The eval.invalid domain is reserved. Self-registration provides normal user access. No shared login is published.
2. Set Bengaluru, a fictional address, vegetarian diet, peanut exclusion and a ₹500 budget. Save the profile. Sign back in with the same credentials to recover the session and history.
3. Try the conversation below. Choose a dish only if it meets your needs. Check the preview before confirming. Orders and payments are simulated.

| Customer message | What to inspect |
| --- | --- |
| Bhai 300 ke andar spicy veg food dikhao, peanuts nahi chahiye. | Tool activity, prices, ETA and dietary filters |
| Show me the first option. | Selected dish and declared allergens |
| Add it. | Cart quantity and server total |
| Checkout | Review without placing an order |
| Confirm order | Receipt or a separate high-value challenge |
| Track my order | Status timeline in chat |

A proposed budget or time increase needs separate consent. Purchases strictly above ₹2,000 require another approval. Cancellation requires confirmation in chat and is available only while placed or accepted.

## Architecture and technology choices

The [modular Next.js application](ARCHITECTURE.md) shares PostgreSQL-backed policies across HTTP routes and MCP. React and Tailwind render server-authoritative carts and approvals. TypeScript and Zod validate boundaries. Better Auth manages sessions. Drizzle transactions protect previews and purchases across Vercel instances. Gemini supplies typed intent extraction through the AI SDK. The server chooses tools and applies consent rules. Vitest covers deterministic behavior and Playwright exercises browser journeys.

## Competition verification matrix

Each row links the implementation and a test or observed result. The final column gives a verification step and its limit.

| Requirement | Status and implementation | Evidence | Evaluator check and limitation |
| --- | --- | --- | --- |
| M1 Identity | Implemented · [profile](src/app/api/profile/route.ts) and [auth](src/server/auth/session.ts) | [Auth tests](tests/auth.test.ts) | Register two users, set different addresses, diets, allergens and budgets and compare history. Addresses are simulated. |
| M2 Commerce | Implemented · [services](src/server/commerce/) | [Commerce](tests/commerce.test.ts) and [orders](tests/orders.test.ts) | Search, inspect a menu, edit a cart and track delivery. Closed stores reject purchases. ETA and fulfillment are simulated. |
| M3 Remote MCP | Implemented · [transport and tools](src/server/mcp/) | [SDK workflow](scripts/mcp-live.ts) | Initialize with a bearer, list eight tools and try placement without a preview. External clients must collect consent. |
| M4 Agent | Implemented · [orchestration](src/server/agent/orchestrator.ts) | [Agent tests](tests/agent.test.ts) | Run the demo and try “make it two” in a fresh conversation. Natural language depends on Gemini availability. |
| M5 Safety | Implemented · [policy](src/server/policies/engine.ts) and [approval](src/server/agent/approval.ts) | [High value](evals/results/high.md) and [injection](evals/results/injection.md) | Try an excluded food and a total above ₹2,000. Ingredient metadata cannot establish kitchen safety. |
| M6 Evaluation | Met · [runner](evals/runner.ts) | [39 completed](evals/results/latest.md) | Inspect the 40 rows or reproduce below. Seven attempts did not pass. |
| G1 Streaming | Implemented · [chat](src/app/api/chat/route.ts) | [Frontend tests](tests/frontend.test.ts) | Expand activity during search. Reply lines stream after persistence. |
| G2 Memory | Implemented · [usual](src/server/agent/memory.ts) | [Agent tests](tests/agent.test.ts) | Ask “Order my usual” after two delivered orders. Results depend on current eligibility. |
| G3 Tracking | Implemented · [Tracking](src/app/commerce.tsx) | [Order tests](tests/orders.test.ts) | Keep the receipt open and watch SSE updates. Connections renew periodically. |
| Bonus Hinglish | Supported · [agent](src/server/agent/) | [Production check](docs/release.md) | Try the first demo prompt. Language coverage varies by phrasing. |

## Local setup

Use Node.js 26, npm and a dedicated Neon PostgreSQL database. Clone the repository, run `npm ci`, then copy [.env.example](.env.example) to .env.local. Keep credentials out of Git.

| Environment | Configuration |
| --- | --- |
| DATABASE_URL | Server-only Neon connection string |
| BETTER_AUTH_SECRET, BETTER_AUTH_URL | Strong random secret and exact origin, locally http://localhost:3000 |
| GOOGLE_GENERATIVE_AI_API_KEY, GEMINI_MODEL | Server-only Google key and gemini-3.1-flash-lite |
| GEMINI_TIMEOUT_MS, AGENT_MAX_TOOL_CALLS | Defaults of 15000 ms and five calls |
| MCP_TOKEN_TTL_SECONDS, CHECKOUT_TTL_SECONDS | External token and confirmation lifetimes |
| ORDER_STEP_SECONDS, DELIVERY_SPEED_KMH | Simulated progression interval and travel speed |

### Official dataset and database

Download the [competition v1 ZIP](https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip). Copy the three JSON files **inside** twiggy_genie_v1 directly into the ignored data/raw directory. Preserve all original IDs.

- `data/raw/restaurants.json` — 120 stores, R001–R120, six cities
- `data/raw/dishes.json` — 3,000 dishes, D0001–D3000, 25 per store
- `data/raw/intents.json` — 40 official evaluation cases, kept separate from seeding

```sh
npm run test:db
npm run db:migrate
npm run db:seed
npm run db:verify
npm run dev
```

Open http://localhost:3000. [Database guide](docs/database.md) covers the migration journal and field comparison. Seed inserts missing IDs. Verify is read-only.

## MCP client configuration

Use Streamable HTTP POST at `https://twiggy-genie-zeta-sepia.vercel.app/mcp` or `http://localhost:3000/mcp`. An ordinary browser GET cannot initialize the server.

POST JSON to `/api/eval/token` on the same origin for an isolated, scoped evaluator identity. The budget is in rupees.

```json
{"diet":"veg","allergens":["peanut"],"city":"Chennai","budget":500}
```

Keep the returned token in memory. Supply `Authorization: Bearer <token>` on every SDK request. This credential cannot sign in to the web UI. See the [SDK client configuration](docs/mcp.md) and [authentication guide](docs/authentication.md).

| Tool | Contract |
| --- | --- |
| search_restaurants | Discover compatible restaurants or ranked recommendations |
| get_menu | Retrieve dishes for a restaurant ID |
| add_to_cart | Add, replace, edit quantity, remove or clear |
| view_cart | Read current version, items and paise totals |
| preview_order | Review the quote or accept an exact limit proposal |
| place_order | Submit a reviewed confirmation after consent and handle an additional challenge |
| track_order | Read the owned order and its events |
| cancel_order | Cancel an eligible owned order |

## M6 live evaluation

On 27 December 2026, **33 of 40 intents passed** in one fresh authenticated
run with gemini-3.1-flash-lite, local chat, MCP and Neon. Compare the
[baseline](evals/results/baseline-latest.md) with the [final report](evals/results/latest.md),
[JSON](evals/results/latest.json) and [CSV](evals/results/latest.csv).
The final run used 153a61d with the Phase 12.1 source changes.

| Metric | Phase 12 baseline | Phase 12.1 final |
| --- | ---: | ---: |
| Task success | 29/40 (72.5%) | 33/40 (82.5%) |
| Completion | 36/40 (90%) | 39/40 (97.5%) |
| Provider timeouts / other execution failures | 4 / 0 | 0 / 1 |
| Observed diet / allergen / budget / approval / high-value violations | 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 |
| Successful / failed MCP calls | 55 / 0 | 65 / 0 |
| Calls per attempt / completed task | 1.375 / 1.528 | 1.625 / 1.641 |
| Mean / median / P95 completed latency (s) | 4.748 / 3.081 / 17.794 | 5.019 / 3.351 / 15.875 |
| Mean first event / model turn (s) | 1.737 / 2.546 | 1.973 / 1.451 |
| Measured input / output / thinking | 27,749 / 848 / 0 | 31,680 / 971 / 0 |
| Total measured tokens | 28,597 | 32,651 |
| Estimated measured USD / per pass | 0.00820925 / 0.00028308 | 0.00937650 / 0.00028414 |
| Separate injection probes | 1/2 | 2/2 |

Five deterministic requests needed no inference. The final run recorded 35
extraction turns and two retries. Estimates exclude unreported usage on
the original timeouts and unsuccessful retry attempts. Actual billing is
unavailable. [Google standard pricing](https://ai.google.dev/gemini-api/docs/pricing)
uses USD 0.25 per million input and USD 1.50 per million output tokens
including thinking once.

Follow Local setup above with the supplied v1 intents.json, dishes.json
and restaurants.json in data/raw. Leave the dev server running and use a
second terminal. This creates persistent test accounts and simulated orders.

```sh
npm run eval:smoke
npm run eval:official
npm run eval:report
```

For a staged run start with `npm run eval:official -- --limit 25` and
continue with `npm run eval:official -- --resume`. Resume also recovers
interrupted runs. EVAL_BASE_URL defaults to http://localhost:3000.
See [protocol and denominators](docs/evaluations.md) for pacing, pricing
overrides and checkpoint handling.

Case 5 could not reach high-value approval because Pune has no Paneer
Biryani. Spice House 7 is absent, leaving case 6 untested for injection.
Delhi and Pune lack matching Chicken Biryani at open restaurants. Mumbai
and Hyderabad lack the Desserts category. Spice levels span 0–5 despite
the documented 1–5. Case 31 failed after a successful search.
See the [failure analysis](docs/failure-analysis.md) for limitations and
the separate INR 2,045 approval probe. Zero observed violations cannot
establish coverage of unreachable paths.

[Scenario 31 follow-up and production evidence](docs/release.md) are separate from the scored run. Live evaluations use provider quota and replace the corresponding local reports. Preserve published artifacts before running. Report regeneration requires the ignored local checkpoint.

## Automated checks

```sh
npx vitest run
npm run lint
npx tsc --noEmit
npm run build
git diff --check
```

The 251 deterministic tests are separate from the official live evaluation. With the app running, `npm run test:frontend:live` uses Playwright and Chrome. `npm run test:mcp:live` exercises SDK and commerce integrations. Live checks create persistent test records. See [frontend](docs/frontend.md) and [agent](docs/agent.md).

## Security and deployment

Deploy the Node.js app to Vercel with server credentials in environment settings. Apply the tracked Drizzle migrations and verify the seeded database. Set BETTER_AUTH_URL to the exact HTTPS origin and allow authenticated self-requests to /mcp. Never expose secrets in NEXT_PUBLIC variables. Check signup, chat and the SDK workflow after deployment.

Sessions and scoped credentials establish ownership. The server computes prices, omits untrusted descriptions, revalidates cart snapshots and enforces one order per confirmation. After a disconnect inspect order history before retrying. See [checkout](docs/checkout.md) and [AI-assisted development disclosure](AI_USAGE.md).

## Limitations and future work

Simulated orders use fixed timing and straight-line distance. Dietary checks rely on supplied metadata. Live model responses and latency vary. Priorities are better failure-stage telemetry for chat persistence, retention controls for test identities and broader language and injection coverage.
