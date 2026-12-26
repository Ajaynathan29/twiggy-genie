# Twiggy Genie

A Next.js and Neon PostgreSQL backend for simulated food ordering. The
competition MCP server is at http://localhost:3000/mcp using Streamable
HTTP. [MCP tools, client examples and Inspector setup](docs/mcp.md)

## Local setup

1. Use Node.js 26 and npm ci. Configure the ignored .env.local from
   .env.example. Keep credentials server-side and configure BETTER_AUTH_URL
   for the actual application origin.
2. Place the official v1 JSON files directly under data/raw/. Follow
   [database setup](docs/database.md) and run npm run db:migrate,
   npm run db:seed and npm run db:verify against the intended database.
3. Start npm run dev on port 3000. POST /api/eval/token with
   {"diet":"veg","allergens":["peanut"],"city":"Chennai","budget":500}.
   Supply the returned credential as Authorization: Bearer <token> on every
   MCP request. Do not paste credentials into chat, URLs or logs.
4. Run npm run test:mcp and npm run test:mcp:live. The latter uses the
   official TypeScript client and creates test identities and simulated
   orders. MCP_BASE_URL selects a different HTTPS test origin.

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
npm run test:orders and npm run test:mcp. Run the corresponding :live
scripts for auth, commerce, orders and mcp with the app running on the same
test database. Finish with npm run lint, npx tsc --noEmit, npm run build
and git diff --check.
