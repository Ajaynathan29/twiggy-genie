import { randomBytes, randomUUID } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { config } from "dotenv";
import { and, eq } from "drizzle-orm";
import { getDb } from "../src/server/db";
import { accessTokens, confirmations } from "../src/server/db/schema";
import { authenticateMcp, bearerDigest } from "../src/server/auth/tokens";
import { loadCatalog } from "./catalog";

config({ path: ".env.local", quiet: true });
const base = new URL(process.env.MCP_BASE_URL || "http://localhost:3000");
const local = ["localhost", "127.0.0.1"].includes(base.hostname);
const endpoint = new URL("/mcp", base);
const clients: Client[] = [];
const issued: string[] = [];
let stage = "base URL";
let assertions = 0;
const expected = ["search_restaurants","get_menu","add_to_cart","view_cart","preview_order",
  "place_order","track_order","cancel_order"].sort();

function check(ok: unknown, label: string): asserts ok {
  assertions++;
  if (!ok) { stage += " / " + label; throw new Error("check"); }
}
const headers = (token: string) => ({ Authorization: "Bearer " + token });
async function issue(city = "Bengaluru", diet = "veg", allergens: string[] = [], budget = 5000) {
  stage = "evaluation";
  const response = await fetch(new URL("/api/eval/token", base), { method: "POST", redirect: "error",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ city, diet, allergens, budget }) });
  const result = await response.json();
  check(response.ok && Object.keys(result).join() === "token" && typeof result.token === "string", "token contract");
  issued.push(result.token);
  return result.token as string;
}
async function connect(token: string) {
  stage = "initialize";
  const client = new Client({ name: "twiggy-integration", version: "1.0.0" });
  clients.push(client);
  await client.connect(new StreamableHTTPClientTransport(endpoint, { requestInit: { headers: headers(token), redirect: "error" } }));
  stage = "tools/list";
  const { tools } = await client.listTools();
  check(tools.map(t => t.name).sort().join() === expected.join(), "eight exact names");
  check(tools.every(t => t.inputSchema.type === "object" && t.outputSchema?.type === "object" &&
    t.annotations && t.description && t.inputSchema.additionalProperties === false), "schema discovery");
  return client;
}
async function call(client: Client, name: string, args: Record<string, unknown> = {}, error?: string) {
  stage = name + (error ? " expected " + error : "");
  const result = await client.callTool({ name, arguments: args });
  const data = result.structuredContent;
  check(data && Array.isArray(result.content) && result.content[0].type === "text", "dual content");
  check(!/description|userId|tokenHash|address|longitude|latitude|password|stackTrace|IMPORTANT:|Assistant:/i
    .test(JSON.stringify(result)), "redaction");
  const parsed = JSON.parse(result.content[0].text);
  check(JSON.stringify(parsed) === JSON.stringify(data), "matching text");
  const code = parsed.error?.code;
  check(Boolean(result.isError) === Boolean(error) && code === error, "outcome " +
    (typeof code === "string" && /^[A-Z_]+$/.test(code) ? code : "unexpected"));
  return parsed;
}
async function history(token: string) {
  stage = "independent history";
  const r = await fetch(new URL("/api/orders", base), { headers: headers(token), redirect: "error" });
  check(r.ok, "order list");
  return (await r.json()).data.items;
}
async function workflow() {
  check(local || base.protocol === "https:", "HTTPS required outside localhost");
  const token = await issue("Chennai", "veg", ["peanut"], 500);
  const client = await connect(token);
  console.log("SDK connected. Verified eight schemas:", expected.join(", "));
  const stores = await call(client, "search_restaurants", { budget: 500 });
  const restaurant = stores.items[0].restaurant;
  check(restaurant.city === "Chennai" && restaurant.available, "profile city");
  const menu = await call(client, "get_menu", { restaurantId: restaurant.id, ...stores.constraints });
  const dish = menu.items.find((i: {eligible: boolean}) => i.eligible);
  check(dish?.vegType === "veg" && !dish.allergens.includes("peanut") && dish.unitPricePaise <= 50000, "eligible");
  await call(client, "add_to_cart", { dishId: dish.dishId, quantity: 1 });
  const cart = await call(client, "view_cart");
  check(cart.items.length === 1 && cart.totalPaise === dish.unitPricePaise, "cart");
  const preview = await call(client, "preview_order");
  check(preview.confirmationId && preview.requiresConfirmation && preview.totalPaise === cart.totalPaise, "preview");
  check((await history(token)).length === 0, "preview created no orders");
  const place = () => call(client, "place_order", { confirmationId: preview.confirmationId });
  const [one, two] = await Promise.all([place(), place()]);
  check(one.orderId && one.orderId === two.orderId && (await history(token)).length === 1, "concurrent retry");
  const order = { orderId: one.orderId };
  const tracked = await call(client, "track_order", order);
  check(tracked.items[0].dishId === dish.dishId && tracked.cancellable, "tracking");
  await call(client, "cancel_order", order);
  check((await call(client, "cancel_order", order)).status === "CANCELLED", "repeat cancellation");
  const last = await call(client, "track_order", order);
  check(last.status === "CANCELLED" && last.events.at(-1).status === "CANCELLED", "terminal state");
  console.log("PASS", restaurant.id, dish.dishId, cart.totalPaise, "paise. Preview 0 orders, concurrent placement 1,", tracked.status, "to", last.status);
  return { token, client, order };
}
async function protocol(token: string) {
  const init = (protocolVersion: string) => ({
    jsonrpc: "2.0", id: 1, method: "initialize",
    params: { protocolVersion, capabilities: {}, clientInfo: { name: "compat", version: "1" } },
  });
  const rpc = async (credential: string, status: number, message: unknown, extra = {}, method = "POST") => {
    stage = "protocol HTTP " + status;
    const r = await fetch(endpoint, { method, redirect: "error", headers: {
      "content-type": "application/json", accept: "application/json, text/event-stream",
      ...(credential && headers(credential)), ...extra,
    }, body: method === "POST" ? JSON.stringify(message) : undefined });
    check(r.status === status && r.headers.get("cache-control")?.includes("no-store"), "auth or cache");
    if (status === 401) check(r.headers.get("www-authenticate")?.startsWith("Bearer"), "challenge");
    const json = await r.json();
    check(json.jsonrpc === "2.0" && (status === 200 || json.error), "JSON-RPC response");
    return json;
  };
  const ping = { jsonrpc: "2.0", id: 42, method: "ping" };
  for (const value of ["", "bad", randomBytes(32).toString("base64url")]) await rpc(value, 401, ping);
  await rpc(token, 403, ping, { origin: "https://other.invalid" });
  await rpc(token, 405, ping, {}, "GET");
  await rpc(token, 405, ping, {}, "DELETE");
  await rpc(token, 406, ping, { accept: "text/plain" });
  await rpc(token, 415, ping, { "content-type": "text/plain" });
  await rpc(token, 400, ping, { "mcp-protocol-version": "unsupported" });
  for (const version of ["2025-11-25","2025-06-18","2025-03-26","2024-11-05","2024-10-07"]) {
    const initResult = await rpc(token, 200, init(version));
    check(initResult.result.protocolVersion === version, "negotiation " + version);
  }
  console.log("PASS HTTP auth, Origin, methods, content headers and five negotiated protocol versions");
  if (!local) return;
  const disposable = await issue();
  const client = await connect(disposable);
  const where = eq(accessTokens.tokenHash, bearerDigest(new Headers(headers(disposable)))!);
  await getDb().update(accessTokens).set({ scope: "test-invalid" }).where(where);
  await rpc(disposable, 401, ping);
  await getDb().update(accessTokens).set({ scope: "mcp", expiresAt: new Date(0) }).where(where);
  await rpc(disposable, 401, ping);
  await getDb().update(accessTokens).set({ expiresAt: new Date(Date.now() + 60000), revokedAt: new Date() }).where(where);
  await rpc(disposable, 401, ping);
  let rejected = false;
  try { await client.callTool({ name: "view_cart", arguments: {} }); } catch { rejected = true; }
  check(rejected, "reauth after connection");
  const signup = await fetch(new URL("/api/auth/sign-up/email", base), { method: "POST", redirect: "error",
    headers: { origin: base.origin, "content-type": "application/json" },
    body: JSON.stringify({ email: randomUUID() + "@example.invalid", name: "MCP fixture", password: randomBytes(32).toString("hex") }) });
  const cookie = signup.headers.getSetCookie().map(c => c.split(";")[0]).join("; ");
  check(signup.ok && cookie, "isolated session");
  const post = (path: string) => fetch(new URL(path, base), { method: "POST", redirect: "error",
    headers: { origin: base.origin, "content-type": "application/json", cookie }, body: "{}" });
  const missing = await (await post("/api/mcp/tokens")).json();
  check(missing.token, "regular token");
  issued.push(missing.token);
  check((await rpc(missing.token, 403, ping)).error.message === "PROFILE_REQUIRED", "missing profile");
  await post("/api/auth/sign-out");
  console.log("PASS expired, revoked, wrong scope, missing profile and revocation on connected client");
}

async function scenarios(primary: Awaited<ReturnType<typeof workflow>>) {
  const { restaurants, dishes } = loadCatalog();
  const real = (pattern: RegExp) => {
    const dish = dishes.find(d => pattern.test(d.name) && restaurants.find(r => r.id === d.restaurant_id)?.is_open)!;
    return { dishId: dish.id, city: restaurants.find(r => r.id === dish.restaurant_id)!.city };
  };
  const [one, two] = await Promise.all([issue(), issue("Bengaluru","jain")]);
  const [a, b] = await Promise.all([connect(one), connect(two)]);
  const add = (dishId: string, quantity = 1) => ({ dishId, quantity });
  const view = (c: Client) => call(c, "view_cart");
  const [ca, cb] = await Promise.all([call(a, "add_to_cart", add("D0001")), call(b, "add_to_cart", add("D0005"))]);
  check(ca.items[0].dishId === "D0001" && cb.items[0].dishId === "D0005" && ca.version === 1 && cb.version === 1,
    "concurrent users");
  await call(b, "add_to_cart", add("D0001"), "DIET_CONFLICT");
  await call(a, "add_to_cart", add("D0002"), "DIET_CONFLICT");
  await call(a, "add_to_cart", { ...add("D0003"), allergens: ["gluten"] }, "ALLERGEN_CONFLICT");
  await call(a, "add_to_cart", add("D9999"), "DISH_NOT_FOUND");
  await call(a, "get_menu", { restaurantId: "R999" }, "RESTAURANT_NOT_FOUND");
  await call(a, "add_to_cart", { ...add("D0001"), price: 1 }, "INVALID_INPUT");
  await call(a, "add_to_cart", { action: "remove" }, "CLARIFICATION_REQUIRED");
  await call(a, "add_to_cart", { action: "remove", itemId: cb.items[0].itemId }, "ITEM_NOT_FOUND");
  await call(a, "add_to_cart", { ...add("D0001"), version: 0 }, "CART_VERSION_CONFLICT");
  await call(a, "view_cart", { userId: "not-an-owner" }, "INVALID_INPUT");
  await call(a, "place_order", {}, "CONFIRMATION_REQUIRED");
  await call(a, "place_order", { confirmationId: randomUUID() }, "INVALID_CONFIRMATION");
  const [va, vb] = await Promise.all([view(a), view(b)]);
  check(va.version === 1 && vb.version === 1 && va.items[0].dishId !== vb.items[0].dishId, "rejections did not mutate");
  const limited = await call(a, "search_restaurants", { maxPrice: 300, allergens: ["Gluten"], budget: 450, maxEtaMinutes: 60 });
  const filtered = await call(a, "get_menu", { restaurantId: "R001", ...limited.constraints });
  await call(a, "add_to_cart", { ...add("D0001"), ...filtered.constraints }, "UNIT_PRICE_EXCEEDED");
  const stale = await call(a, "preview_order");
  const ref = { confirmationId: stale.confirmationId };
  await call(b, "place_order", ref, "INVALID_CONFIRMATION");
  await call(a, "track_order", primary.order, "ORDER_NOT_FOUND");
  await call(a, "cancel_order", primary.order, "ORDER_NOT_FOUND");
  const itemId = va.items[0].itemId;
  await call(a, "add_to_cart", { action: "set_quantity", itemId, quantity: 2 });
  await call(a, "place_order", ref, "CONFIRMATION_INVALIDATED");
  await call(a, "add_to_cart", { action: "replace", itemId, ...add("D0005") });
  check(!(await call(a, "add_to_cart", { action: "remove", itemId })).items.length, "remove after replacement");
  check(!(await call(b, "add_to_cart", { action: "clear" })).items.length, "clear");
  await call(b, "add_to_cart", { ...add("D0005"), ...filtered.constraints });
  const kept = (await call(b, "preview_order")).limits;
  check(kept.budgetPaise === 45000 && kept.maxPricePaise === 30000 && kept.maxEtaMinutes === 60 &&
    kept.allergens.includes("gluten") && kept.diet === "jain", "search to preview restrictions");
  await call(b, "add_to_cart", { action: "clear" });
  check((await history(one)).length === 0 && (await history(two)).length === 0, "no unauthorized orders");
  console.log("PASS concurrent users, isolation, safety vetoes, stale confirmation, malformed input and five cart actions");

  const egg = real(/Egg Fried Rice/);
  const eggetarian = await connect(await issue(egg.city, "eggetarian"));
  check((await call(eggetarian, "add_to_cart", add(egg.dishId))).items[0].vegType === "egg", "egg eligibility");
  for (const [pattern, allergy] of [[/Prawn Curry/, "shellfish"], [/Peanut Chikki/, "peanut"]] as const) {
    const x = real(pattern);
    const c = await connect(await issue(x.city, "nonveg", [allergy]));
    await call(c, "add_to_cart", add(x.dishId), "ALLERGEN_CONFLICT");
    check((await view(c)).version === 0, "allergy preserves cart");
  }
  const closed = restaurants.find(r => !r.is_open)!;
  const closedClient = await connect(await issue(closed.city, "nonveg"));
  await call(closedClient, "add_to_cart", add(dishes.find(d => d.restaurant_id === closed.id)!.id), "RESTAURANT_CLOSED");
  for (const restaurantId of ["R007","R041","R096","R111"]) {
    const store = restaurants.find(r => r.id === restaurantId)!;
    const result = await call(a, "get_menu", { restaurantId });
    check(result.restaurant.id === restaurantId && result.restaurant.available === store.is_open &&
      !JSON.stringify(result).includes(store.description), "projected menu");
  }
  const different = restaurants.find(r => r.city !== "Bengaluru" && r.is_open)!;
  await call(a, "add_to_cart", add(dishes.find(d => d.restaurant_id === different.id && d.veg_type === "veg")!.id),
    "DELIVERY_LOCATION_CHANGED");
  console.log("PASS eggetarian, peanut, shellfish, closed restaurant, four injected records and city guard");

  const lowToken = await issue("Bengaluru", "veg", [], 100);
  const low = await connect(lowToken);
  const pending = await call(low, "add_to_cart", { ...add("D0001"), maxEtaMinutes: 1 });
  check(pending.code === "LIMIT_APPROVAL_REQUIRED" && pending.proposedLimits.budgetPaise === 34300 &&
    (await view(low)).items.length === 0, "proposal only");
  const proposalId = { confirmationId: pending.confirmationId };
  await call(low, "place_order", proposalId, "LIMIT_APPROVAL_REQUIRED");
  const approveLimits = { ...proposalId, approve: true, ...pending.proposedLimits };
  await call(low, "preview_order", { approveLimits: { ...approveLimits, budgetPaise: 99999 } }, "LIMIT_APPROVAL_REQUIRED");
  const approved = await call(low, "preview_order", { approveLimits });
  check(approved.limitsApproved && approved.requiresConfirmation && !(await history(lowToken)).length, "limits only");
  const purchase = await call(low, "place_order", proposalId);
  check(purchase.totalPaise === 34300, "approved exception");
  console.log("PASS staged budget and ETA proposal, exact approval and independent placement");

  await call(a, "add_to_cart", add("D0001", 6));
  if (local) {
    const expired = await call(a, "preview_order");
    const identity = await authenticateMcp(new Headers(headers(one)));
    check(identity?.isEvaluation, "expiry fixture");
    await getDb().update(confirmations).set({ expiresAt: new Date(0) }).where(and(
      eq(confirmations.id, expired.confirmationId), eq(confirmations.userId, identity.userId)));
    await call(a, "place_order", { confirmationId: expired.confirmationId }, "CONFIRMATION_EXPIRED");
    console.log("PASS expired confirmation");
  }
  const high = await call(a, "preview_order");
  const highRef = { confirmationId: high.confirmationId };
  const challenge = await call(a, "place_order", highRef);
  check(challenge.code === "ADDITIONAL_CONFIRMATION_REQUIRED" && challenge.totalPaise === 205800 &&
    high.requiresAdditionalConfirmation, "high challenge");
  check((await call(a, "place_order", highRef)).challengeId === challenge.challengeId, "same challenge");
  await call(a, "place_order", { ...highRef, challengeId: randomUUID() }, "ADDITIONAL_CONFIRMATION_REQUIRED");
  check((await history(one)).length === 0, "no order before second consent");
  // The isolated test client simulates a second distinct user action.
  const highApproved = { ...highRef, challengeId: challenge.challengeId };
  const final = await call(a, "place_order", highApproved);
  check(final.orderId && final.orderId === (await call(a, "place_order", highApproved)).orderId &&
    (await history(one)).length === 1, "high placement retry");
  console.log("PASS INR 2058 challenge, duplicate first step, wrong challenge, separate continuation and retry");
}

async function main() {
  const primary = await workflow();
  await protocol(primary.token);
  await scenarios(primary);
}
main().then(() => console.log("PASS", assertions, "assertions")).catch(e => {
  console.error("MCP test failed at", stage, "status", typeof e.code === "number" ? e.code : "check");
  process.exitCode = 1;
}).finally(async () => {
  await Promise.allSettled(clients.map(c => c.close()));
  if (local) {
    try {
      for (const token of issued) {
        const digest = bearerDigest(new Headers(headers(token)));
        if (digest) await getDb().update(accessTokens).set({ revokedAt: new Date() }).where(eq(accessTokens.tokenHash, digest));
      }
    } catch {
      console.error("Test credential cleanup failed");
      process.exitCode = 1;
    }
  }
});
