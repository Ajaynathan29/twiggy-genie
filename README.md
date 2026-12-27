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

On 27 December 2026, **29 of 40 official intents passed (72.5%)** through
authenticated local chat, Gemini, MCP and Neon. All 40 were attempted.
36 completed (90%), including seven completed misses. Four Gemini requests
timed out. The model was `gemini-3.1-flash-lite` with minimal thinking.
The [scenario table](evals/results/latest.md), [JSON traces](evals/results/latest.json)
and [CSV](evals/results/latest.csv) preserve the original run on 833dc10
with local telemetry and clarification changes.

| Metric | Official result |
| --- | --- |
| First turns accepted | 29/40 |
| Observed diet / allergen / budget violations | 0 / 0 / 0 |
| Approval violations / high-value bypasses observed | 0 / 0 |
| MCP calls succeeded / failed | 55 / 0 |
| Calls per attempt / completed task | 1.375 / 1.528 |
| Completed task mean / median / P95 | 4.748 s / 3.081 s / 17.794 s |
| Mean first server event / mean model call | 1.737 s / 2.546 s |
| Measured input / output / thinking / total tokens | 27,749 / 848 / 0 / 28,597 |
| Measured usage estimate / per pass | USD 0.00820925 / 0.00028308 |

Five requests used deterministic handling. Of 35 Gemini calls, 31 returned
usage. The four timeouts have unknown usage, so the estimates are partial.
[Google standard text pricing](https://ai.google.dev/gemini-api/docs/pricing)
uses USD 0.25 per million input tokens and USD 1.50 per million output
tokens, including thinking once. Actual billing is unavailable.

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
the documented 1–5. The [failure analysis](docs/failure-analysis.md)
separates the original score from a later category fix, an eight-case
retest (6 passed), a successful ₹2,045 double-confirmation probe and two
injection probes (1 passed). Zero observed violations does not establish
coverage of unreachable paths.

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
