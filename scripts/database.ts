import { isDeepStrictEqual } from "node:util";
import { Pool } from "@neondatabase/serverless";
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/neon-serverless";
import { migrate } from "drizzle-orm/neon-serverless/migrator";
import { databaseUrl, getDb } from "../src/server/db";
import { restaurants, dishes } from "../src/server/db/schema";
import { loadCatalog } from "./catalog";

config({ path: ".env.local", quiet: true });

async function main() {
  const action = process.argv[2];
  if (action === "migrate") {
    // Use a session for transactional DDL and migration history.
    const pool = new Pool({ connectionString: databaseUrl() });
    try {
      await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
      console.log("Migrations current");
    } finally {
      await pool.end();
    }
    return;
  }
  if (action !== "seed" && action !== "verify") throw new Error("Unknown command");
  const source = loadCatalog();
  const db = getDb();
  if (action === "seed") {
    // Neon HTTP batch executes both inserts in a single transaction.
    const [r, d] = await db.batch([
      db.insert(restaurants).values(source.restaurants).onConflictDoNothing({ target: restaurants.id }),
      db.insert(dishes).values(source.dishes).onConflictDoNothing({ target: dishes.id }),
    ]);
    console.log("Inserted restaurants:", r.rowCount, "dishes:", d.rowCount);
  }
  const [storedRestaurants, storedDishes] = await db.batch([
    db.select().from(restaurants), db.select().from(dishes),
  ]);
  verify("restaurants", source.restaurants, storedRestaurants);
  verify("dishes", source.dishes, storedDishes);
  console.log("Cities:", new Set(storedRestaurants.map(r => r.city)).size,
    "closed:", storedRestaurants.filter(r => !r.is_open).length,
    "zero spice:", storedDishes.filter(d => d.spice_level === 0).length);
}

function verify<T extends { id: string }>(table: string, expected: T[], stored: T[]) {
  const byId = new Map(stored.map(row => [row.id, row]));
  const mismatch = expected.find(row => !isDeepStrictEqual(row, byId.get(row.id)));
  if (mismatch || expected.length !== stored.length) {
    console.error("Catalog mismatch", table, mismatch?.id ?? "extra rows", stored.length);
    throw new Error("Verification failed");
  }
  console.log("Verified all fields:", table, stored.length);
}

main().catch(error => {
  // Driver messages and query parameters may contain sensitive data.
  const code = error.cause?.code ?? error.code;
  console.error("Database command failed", error.name, /^[A-Z0-9_]{4,24}$/.test(code) ? code : "");
  process.exitCode = 1;
});
