# Twiggy Genie

Twiggy Genie is a conversational food ordering app built with Next.js,
Gemini, MCP and Neon PostgreSQL. All orders and payments are simulated.
The competition MCP server is at http://localhost:3000/mcp using Streamable
HTTP. [MCP tools, client examples and Inspector setup](docs/mcp.md)

## Try the web app

Open http://localhost:3000 and choose **Create account**. Register with a
unique email and a private password of at least 12 characters. Set a city,
fictional delivery address, diet, allergens and budget. Try “Find spicy
vegetarian food under ₹300 without peanuts.” Expand Genie activity to see
the tools, add a dish and review checkout before confirming. Use Order
history for live status and cancellation. On mobile, open the navigation
menu or tap View cart.

See the [frontend guide](docs/frontend.md) for isolated evaluator setup,
recovery, responsive controls and browser tests. The [agent guide](docs/agent.md)
describes streaming, model configuration and human approval.

## Local setup

1. Use Node.js 26 and npm ci. Configure the ignored .env.local from
   .env.example. Keep credentials server-side and configure BETTER_AUTH_URL
   for the actual application origin.
2. Place the official v1 JSON files directly under data/raw/. Follow
   [database setup](docs/database.md) and run npm run db:migrate,
   npm run db:seed and npm run db:verify against the intended database.
3. Configure GOOGLE_GENERATIVE_AI_API_KEY for natural-language chat and
   start npm run dev on port 3000. For external MCP evaluation only, POST /api/eval/token with
   {"diet":"veg","allergens":["peanut"],"city":"Chennai","budget":500}.
   Supply the returned credential as Authorization: Bearer <token> on every
   MCP request. Do not paste credentials into chat, URLs or logs.
4. Run npm run test:mcp and npm run test:mcp:live. The latter uses the
   official TypeScript client and creates test identities and simulated
   orders. MCP_BASE_URL selects a different HTTPS test origin.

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

## Available tools

- search_restaurants and get_menu discover compatible options.
- add_to_cart and view_cart manage a versioned single-restaurant basket.
- preview_order and place_order use expiring confirmations. Always show the
  preview and obtain permission. Totals above INR 2000 require a separate
  confirmation challenge. A limit increase requires its own approval.
- track_order and cancel_order use persistent simulated order history.
  Ask before cancellation. No real purchases or refunds occur.

See [authentication](docs/authentication.md), [commerce](docs/commerce.md),
[checkout](docs/checkout.md), [architecture decisions](docs/decisions/)
and [AI usage](AI_USAGE.md). For production use a canonical HTTPS origin,
the Node.js runtime, server-only secrets and the exact /mcp path.

## Checks

Run npm run test:db, npm run test:auth, npm run test:commerce,
npm run test:orders, npm run test:mcp, npm run test:agent and npm run test:frontend.
Run npm run test:frontend:live with Chrome and the local server running.
Append -- --gemini for a real provider search. Run the corresponding :live
scripts for auth, commerce, orders and mcp with the app running on the same
test database. Finish with npm run lint, npx tsc --noEmit, npm run build
and git diff --check.
