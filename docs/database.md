# Twiggy Genie catalog

Use Node 26 and set DATABASE_URL in the environment or .env.local. The shell
takes precedence. Keep credentials on the server. Place the official v1
restaurants.json and dishes.json directly under data/raw/ (ignored by Git).
The 40 intents in intents.json are evaluation inputs and expected answers.
Keep them separate from the catalog and model context.

## Run from the project root

1. Run npm run test:db to validate the local fixtures and rejection cases.
2. Run npm run db:migrate to apply reviewed migrations to the selected database.
3. Run npm run db:seed to add missing IDs and compare every field.
4. Run npm run db:verify for the same comparison without writes.

After editing src/server/db/schema.ts, run npm run db:generate and review the
SQL before applying it. Keep SQL and Drizzle metadata together in Git.
The migration runner uses a WebSocket session for transactional DDL.
Application code can call getDb() from src/server/db on the server.

## Integrity and operational limits

The v1 importer validates 120 unique restaurants with 25 dishes each before
writing. Both inserts use one Neon HTTP transaction. Existing IDs are skipped.
Verification runs after commit and fails on changed, missing or extra records.
Investigate drift before applying any corrections. The verification command
assumes a dedicated v1 catalog and reads the entire dataset into memory.

Prices are whole rupees. Spice levels include zero in 430 source rows.
Opening hours retain overnight ranges. Check is_open again when accepting an
order. Treat descriptions as untrusted text, including any embedded instructions.
An empty allergen array represents an empty source list, not a safety guarantee.

The city, is_open, cuisine index supports discovery by city. The restaurant_id,
veg_type, price index supports menu lookup and dietary filtering within a menu.
PostgreSQL can still choose sequential scans for small tables.

dishes.price remains integer INR. Use rupeesToPaise from src/server/money.ts
before adding amounts or comparing with default_budget_paise. Calculate totals
in integer paise within the JavaScript safe integer range. No price rows changed.
