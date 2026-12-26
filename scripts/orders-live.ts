import { randomBytes, randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { config } from "dotenv";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "../src/server/db";
import { confirmations, orders, orderEvents, accessTokens } from "../src/server/db/schema";
import { authenticateMcp } from "../src/server/auth/tokens";
import { transaction } from "../src/server/commerce/cart";

config({ path: ".env.local", quiet: true });
const origin = "http://localhost:3000";
const db = getDb();
type Auth = { token?: string; cookie?: string };
let step = "init";
let checks = 0;
function check(ok: unknown, label: string) {
  checks++;
  if (!ok) { step += " " + label; throw new Error("assertion"); }
}
async function call(auth: Auth, path: string, data?: unknown, expected: number | number[] = 200,
  code?: string, method = data === undefined ? "GET" : "POST") {
  const label = method + " " + path.split("/")[0];
  step = label;
  const response = await fetch(origin + "/api/" + path, { method, redirect: "error",
    headers: { origin, "content-type": "application/json", ...(auth.cookie && { cookie: auth.cookie }),
      ...(auth.token && { authorization: "Bearer " + auth.token }) }, body: JSON.stringify(data) });
  step = label + " expected " + expected + " got " + response.status;
  check([expected].flat().includes(response.status), "status");
  check(response.headers.get("cache-control")?.includes("no-store"), "cache");
  if (path.endsWith("/events") && response.ok) {
    check(response.headers.get("content-type")?.includes("text/event-stream"), "stream headers");
    return response.text();
  }
  const result = await response.json();
  if (code) check(result.error?.code === code, "error code");
  if (path.startsWith("orders")) check(!/userId|password|latitude|longitude|address|tokenHash|description/i.test(JSON.stringify(result)), "projection");
  if (path.startsWith("auth/sign-up")) return { cookie: response.headers.getSetCookie().map(s => s.split(";")[0]).join("; ") };
  return result.data ?? result;
}

async function main() {
  const profile = { city: "Bengaluru", diet: "veg", allergens: ["tree_nut"] };
  const a: Auth = await call({}, "eval/token", { ...profile, budget: 5000 });
  const identity = await authenticateMcp(new Headers({ authorization: "Bearer " + a.token }));
  if (!identity?.isEvaluation) throw new Error("test identity");
  const owner = identity.userId;
  const b: Auth = await call({}, "auth/sign-up/email", { name: "Checkout fixture",
    email: randomUUID() + "@example.invalid", password: randomBytes(30).toString("hex") });
  const prefs = { ...profile, address: "Fixture street", latitude: 12.9716, longitude: 77.5946, default_budget_paise: 50000 };
  await call(b, "profile", prefs, 200, undefined, "PUT");
  const preview = async (auth = a) => (await call(auth, "orders/preview", {})).confirmationId;
  const submit = (confirmationId: string, challengeId?: string) => ({ confirmationId, challengeId });
  const add = (version: number, quantity = 1) => ({ version, quantity, dishId: "D0001" });
  const expire = async (id: string) => {
    await db.update(confirmations).set({ expiresAt: new Date(0) })
      .where(and(eq(confirmations.id, id), eq(confirmations.userId, owner)));
  };
  await call({}, "orders", undefined, 401, "UNAUTHENTICATED");
  await call(a, "orders/preview", {}, 409, "EMPTY_CART");
  await call(a, "orders", {}, 400, "CONFIRMATION_REQUIRED");
  await call(a, "orders", submit(randomUUID()), 404, "INVALID_CONFIRMATION");
  await call(a, "cart/items", add(0));
  const old = await preview();
  await expire(old);
  await call(a, "orders", submit(old), 410, "CONFIRMATION_EXPIRED");
  const first = await preview(), second = await preview();
  check((await call(a, "orders")).items.length === 0, "preview only");
  await call(b, "orders", submit(first), 404, "INVALID_CONFIRMATION");
  const dual = await Promise.all([1, 2].map(() => call(a, "orders", submit(first))));
  const orderId = dual[0].orderId;
  check(orderId && orderId === dual[1].orderId, "duplicate checkout");
  const persisted = await db.select({ id: orders.id }).from(orders).where(eq(orders.userId, owner));
  check(persisted.length === 1 && persisted[0].id === orderId, "persisted count");
  await call(a, "orders", submit(second), 409, "CONFIRMATION_INVALIDATED");
  const empty = await call(a, "cart");
  check(empty.version === 2 && !empty.items.length, "clearing");
  const path = "orders/" + orderId;
  await call(b, path, undefined, 404, "ORDER_NOT_FOUND");
  await call(b, path + "/cancel", {}, 404, "ORDER_NOT_FOUND");
  check((await call(b, "orders")).items.length === 0, "history isolation");
  const tracked = await call(a, path);
  check(tracked.events[0].status === "PLACED" && tracked.items[0].name === "Mysore Masala Dosa" &&
    tracked.items[0].lineSubtotalPaise === 34300 && tracked.totalPaise === 34300, "purchase");
  const cancelled = await Promise.all([call(a, path + "/cancel", {}), call(a, path)]);
  check(cancelled[0].status === "CANCELLED", "cancel");
  check((await call(a, path + "/cancel", {})).events.length === cancelled[0].events.length, "repeat cancellation");
  check((await call(a, path + "/events")).includes("CANCELLED"), "terminal SSE");
  console.log("PASS simultaneous identical placements returned one persisted order, isolation, cancellation and terminal SSE");

  const highCart = await call(a, "cart/items", add(2, 6));
  await call(a, "orders", submit(first));
  check((await call(a, "cart")).version === 3, "retry left new cart intact");
  const high = await preview();
  await call(a, "orders", submit(high, randomUUID()), 409, "INVALID_CONFIRMATION");
  const challenge = await call(a, "orders", submit(high));
  check(challenge.code === "ADDITIONAL_CONFIRMATION_REQUIRED" && challenge.totalPaise === 205800 &&
    challenge.challengeId === (await call(a, "orders", submit(high))).challengeId, "repeat challenge");
  await call(a, "orders", submit(high, randomUUID()), 409, "ADDITIONAL_CONFIRMATION_REQUIRED");
  check((await call(a, "orders")).items.length === 1, "no initial placement");
  await call(a, "cart/items/" + highCart.items[0].id, { version: 3, quantity: 7 }, 200, undefined, "PATCH");
  await call(a, "orders", submit(high, challenge.challengeId), 409, "CONFIRMATION_INVALIDATED");
  const fresh = await preview();
  const next = await call(a, "orders", submit(fresh));
  await call(a, "orders", submit(fresh, challenge.challengeId), 409, "ADDITIONAL_CONFIRMATION_REQUIRED");
  const large = await call(a, "orders", submit(fresh, next.challengeId));
  check(large.totalPaise === 240100, "high-value placement");
  check((await call(a, "orders", submit(fresh, next.challengeId))).orderId === large.orderId, "high retry");
  console.log("PASS high-value challenge, duplicate first step, stale approval, separate consent and safe retry");

  // Accelerate only the new isolated order. Preserve its real creation timestamp.
  await db.update(orders).set({ stepSeconds: 1 }).where(and(eq(orders.id, large.orderId), eq(orders.userId, owner)));
  const largePath = "orders/" + large.orderId;
  const stream = await call(a, largePath + "/events");
  check(stream.includes("DELIVERED") && stream.includes("event: status"), "SSE catch-up");
  console.log("Live SSE status frames", stream.split("event: status").length - 1);
  await wait(50);
  const race = await Promise.all([call(a, largePath), call(a, largePath + "/cancel", {}, 409, "CANCELLATION_NOT_ALLOWED")]);
  check(race[0].events.map((e: {status: string}) => e.status).join() ===
    "PLACED,ACCEPTED,PREPARING,OUT_FOR_DELIVERY,DELIVERED", "recovery");
  check((await call(a, largePath)).events.length === 5, "event uniqueness");
  console.log("PASS lifecycle catch-up, cancellation versus progression and terminal event uniqueness");

  const proposed = { action: "add", input: { ...add(5), budgetPaise: 10000, maxEtaMinutes: 1 } };
  const pending = await call(a, "orders/proposals", proposed);
  const approval = { confirmationId: pending.confirmationId, approve: true, ...pending.proposedLimits };
  await call(a, "orders", submit(pending.confirmationId), 409, "LIMIT_APPROVAL_REQUIRED");
  await call(a, "orders/approve-limits", { ...approval, budgetPaise: 99999 }, 409, "LIMIT_APPROVAL_REQUIRED");
  await expire(pending.confirmationId);
  await call(a, "orders/approve-limits", approval, 410, "CONFIRMATION_EXPIRED");
  const valid = await call(a, "orders/proposals", proposed);
  await call(a, "orders/approve-limits", { ...approval, confirmationId: valid.confirmationId });
  check((await call(a, "orders", submit(valid.confirmationId))).totalPaise === 34300, "approved limits");
  check((await call(a, "mcp/identity")).profile.default_budget_paise === 500000, "profile unchanged");
  await call(a, "orders/proposals", { action: "add", input: { ...add(6), budgetPaise: 1, dishId: "D0003" } }, 422, "ALLERGEN_CONFLICT");
  console.log("PASS scoped budget and time proposal, wrong amount, expiry, immutable profile and safety veto");

  await call(b, "cart/items", add(0));
  const browser = await preview(b);
  await call(b, "orders", submit(browser), 409, "CONFIRMATION_REQUIRED");
  await call(b, "orders/approve", { confirmationId: browser, approve: true });
  await call(b, "profile", { ...prefs, address: "Changed fixture" }, 200, undefined, "PUT");
  await call(b, "orders", submit(browser), 409, "DELIVERY_LOCATION_CHANGED");
  const updated = await preview(b);
  await call(b, "orders/approve", { confirmationId: updated, approve: true });
  check((await call(b, "orders", submit(updated))).orderId, "session checkout");
  await call(b, "cart/items", add(2));
  const profileRace = await preview(b);
  await call(b, "orders/approve", { confirmationId: profileRace, approve: true });
  const [concurrent] = await Promise.all([
    call(b, "orders", submit(profileRace), [200, 409, 422]),
    call(b, "profile", { ...prefs, diet: "jain" }, 200, undefined, "PUT"),
  ]);
  const visible = await call(b, "orders");
  const browserCart = await call(b, "cart");
  check(concurrent.orderId ? visible.items.length === 2 && browserCart.items.length === 0 :
    visible.items.length === 1 && !browserCart.eligible && browserCart.items.length === 1 &&
      ["DIET_CONFLICT","DELIVERY_LOCATION_CHANGED","CONFIRMATION_INVALIDATED"].includes(concurrent.error.code),
    "atomic profile race");
  console.log("PASS profile race", concurrent.orderId ? "checkout committed first" : "profile edit blocked checkout");
  await call(b, "auth/sign-out", {});
  console.log("PASS browser confirmation boundary, stale address and explicit browser placement");

  const cart = await call(a, "cart/items", add(6));
  const p = await preview(), q = await preview();
  const two = await Promise.all([p, q].map(id => call(a, "orders", submit(id), [200, 409])));
  check(two.filter(x => x.orderId).length === 1 && two.some(x => x.error?.code === "CONFIRMATION_INVALIDATED"), "competing previews");
  const again = await call(a, "cart/items", add(cart.version + 1));
  const competing = await preview();
  const [placement, edit] = await Promise.all([
    call(a, "orders", submit(competing), [200, 409]),
    call(a, "cart/items/" + again.items[0].id, { quantity: 2, version: again.version }, [200, 409], undefined, "PATCH"),
  ]);
  const final = await call(a, "cart");
  check(Boolean(placement.orderId) !== Boolean(edit.items) && final.version === again.version + 1 &&
    (placement.orderId ? !final.items.length : final.items[0].quantity === 2), "edit versus checkout");
  const count = (await call(a, "orders")).items.length;
  check(count === (placement.orderId ? 5 : 4), "final count");
  console.log("PASS competing previews and cart race, final order count", count, "cart version", final.version, "lines", final.items.length);
  // Force a unique event violation after a real write and verify full rollback.
  let rejected = false;
  try {
    await transaction(async tx => {
      await tx.update(orders).set({ totalPaise: 1 }).where(and(eq(orders.id, orderId), eq(orders.userId, owner)));
      await tx.insert(orderEvents).values({ orderId, status: "PLACED", source: "rollback-test", at: new Date() });
    });
  } catch (error) {
    rejected = (error as { cause?: { code?: string } }).cause?.code === "23505";
  }
  check(rejected && (await call(a, path)).totalPaise === 34300, "rollback");
  await db.update(accessTokens).set({ revokedAt: sql`clock_timestamp()` }).where(eq(accessTokens.userId, owner));
  console.log("PASS forced rollback and receipt preservation.", checks, "checks including response contracts");
}
main().catch(() => { console.error("Live order check failed at", step); process.exitCode = 1; });
