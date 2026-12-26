import { randomBytes, randomUUID } from "node:crypto";

const origin = "http://localhost:3000";
let step = "";
function check(ok: unknown, label: string) {
  if (!ok) throw new Error(label);
}
type Credentials = { cookie?: string; token?: string };
async function request(auth: Credentials, path: string, method = "GET", data?: unknown,
  status: number | number[] = 200, error?: string, source = origin) {
  step = method + " " + path;
  const res = await fetch(origin + "/api/" + path, {
    method, redirect: "error", headers: { origin: source, "content-type": "application/json",
      ...(auth.token && { authorization: "Bearer " + auth.token }), ...(auth.cookie && { cookie: auth.cookie }) },
    body: JSON.stringify(data),
  });
  step += " HTTP " + res.status;
  check([status].flat().includes(res.status), "status");
  check(res.headers.get("cache-control")?.includes("no-store"), "cache");
  const result = await res.json();
  if (error) check(result.success === false && result.error.code === error, "error code");
  if (result.success === true) check(!/description|tokenHash|password|userId|email|address/i.test(JSON.stringify(result)), "redaction");
  return { data: result.data ?? result, status: res.status,
    cookie: res.headers.getSetCookie().map(c => c.split(";")[0]).join("; ") };
}

async function main() {
  const prefs = { city: "Bengaluru", diet: "veg", allergens: ["tree_nut"] };
  const profile = { ...prefs, address: "Test location", latitude: 12.9716, longitude: 77.5946,
    default_budget_paise: 300000 };
  const { cookie } = await request({}, "auth/sign-up/email", "POST", {
    name: "Commerce test", email: randomUUID() + "@example.invalid", password: randomBytes(32).toString("hex"),
  });
  const a = { cookie };
  await request({}, "cart", "GET", undefined, 401, "UNAUTHENTICATED");
  await request(a, "cart", "GET", undefined, 409, "PROFILE_REQUIRED");
  await request(a, "profile", "PUT", profile);
  const { data: b } = await request({}, "eval/token", "POST", { ...prefs, diet: "nonveg", allergens: ["shellfish"], budget: 500 });
  await request({ cookie, token: "invalid" }, "cart", "GET", undefined, 401, "UNAUTHENTICATED");
  await request(b, "cart/items", "POST", { dishId: "D0357", quantity: 1, version: 0 }, 422, "ALLERGEN_CONFLICT");
  const restaurants = (await request(a, "restaurants?city=Bengaluru&cuisine=South%20Indian&sort=price")).data;
  check(restaurants.total > 0 && restaurants.items.every((x: { restaurant: { cuisine: string } }) =>
    x.restaurant.cuisine === "South Indian"), "discovery");
  const menu = (await request(a, "restaurants/R001/menu?diet=nonveg&pageSize=50")).data;
  check(menu.items.length && menu.items.every((d: { vegType: string; allergens: string[] }) =>
    d.vegType === "veg" && !d.allergens.includes("tree_nut")), "menu");
  await request(a, "restaurants?minRating=9", "GET", undefined, 400, "INVALID_INPUT");
  await request(a, "restaurants/R999/menu", "GET", undefined, 404, "RESTAURANT_NOT_FOUND");
  const exact = (await request(a, "recommendations", "POST", { budgetPaise: 30000, maxEtaMinutes: 40, minSpice: 3 })).data;
  check(exact.status === "EXACT", "recommendation");
  const best = exact.items[0].item;
  console.log("Exact", best.dishId, best.name, best.unitPricePaise, best.estimatedDeliveryMinutes);
  const alt = (await request(a, "recommendations", "POST", { name: "Chaat Hub 1", budgetPaise: 25000, maxEtaMinutes: 35 })).data;
  check(alt.status === "ALTERNATIVES" && alt.alternatives.length === 2 && alt.alternatives[0].approvalRequired, "negotiation");
  for (const x of alt.alternatives) console.log("Alternative", x.item.dishId, x.item.name, x.item.unitPricePaise,
    x.item.estimatedDeliveryMinutes, x.extraPaise, x.extraMinutes);
  const denied = (await request(b, "recommendations", "POST", { city: "Chennai", search: "prawn" })).data;
  check(denied.status === "NO_SAFE_ALTERNATIVE", "allergen");
  console.log("PASS sessions, bearer, discovery, menu, recommendations, negotiation and no-match");
  const post = (dishId: string, version: number, quantity = 1) => ({ dishId, version, quantity });
  check((await request(a, "cart")).data.version === 0, "empty cart");
  await request(a, "cart/items", "POST", post("D0001", 0), 403, "FORBIDDEN", "https://other.invalid");
  await request(a, "cart/items", "POST", { ...post("D0001", 0), price: 1 }, 400, "INVALID_INPUT");
  await request(a, "cart/items", "POST", post("D0001", 0, 0), 400, "INVALID_QUANTITY");
  await request(a, "cart/items", "POST", post("D0002", 0), 422, "DIET_CONFLICT");
  await request(a, "cart/items", "POST", post("D0301", 0), 422, "RESTAURANT_CLOSED");
  await request(a, "cart/items", "POST", post("D0001", 0, 9), 422, "BUDGET_EXCEEDED");
  await request(a, "cart/items", "POST", { ...post("D0001", 0), maxEtaMinutes: 1 }, 422, "ETA_EXCEEDED");
  const first = (await request(a, "cart/items", "POST", post("D0001", 0))).data;
  check(first.version === 1 && first.totals.totalPaise === 34300, "add");
  const path = "cart/items/" + first.items[0].id;
  await request(b, path, "DELETE", { version: 0 }, 404, "ITEM_NOT_FOUND");
  await request(a, "cart/items", "POST", post("D0151", 1), 409, "RESTAURANT_MISMATCH");
  await request(a, path, "PUT", post("D0003", 1), 422, "ALLERGEN_CONFLICT");
  const unchanged = (await request(a, "cart")).data;
  check(unchanged.items[0].dishId === "D0001" && unchanged.version === 1, "atomic failure");
  const race = await Promise.all([2, 3].map(quantity => request(a, path, "PATCH", { version: 1, quantity }, [200, 409])));
  check(race.filter(r => r.status === 200).length === 1 &&
    race.find(r => r.status === 409)?.data.error.code === "CART_VERSION_CONFLICT", "race");
  const after = (await request(a, "cart")).data;
  check(after.version === 2 && after.items[0].quantity === race.find(r => r.status === 200)?.data.items[0].quantity, "winner");
  console.log("PASS concurrency: one 200 and one 409, verified winner and version 2");
  const swapped = (await request(a, path, "PUT", post("D0005", 2))).data;
  check(swapped.items[0].dishId === "D0005" && swapped.version === 3, "swap");
  const multiple = (await request(a, "cart/items", "POST", post("D0001", 3))).data;
  check(multiple.delivery.prepMinutes === 30 && multiple.items.length === 2, "multiple");
  await request(a, "profile", "PUT", { ...profile, diet: "jain" });
  const stale = (await request(a, "cart")).data;
  check(!stale.eligible && stale.issues.includes("DIET_CONFLICT"), "profile change");
  const removed = (await request(a, "cart/items/" + multiple.items[1].id, "DELETE", { version: 4 })).data;
  check(removed.eligible && removed.version === 5, "remove");
  const empty = (await request(a, "cart", "DELETE", { version: 5 })).data;
  check(empty.restaurantId === null && empty.version === 6 && !empty.items.length, "clear");
  await request(a, "profile", "PUT", { ...profile, allergens: [] });
  const switched = (await request(a, "cart/items", "POST", post("D0151", 6))).data;
  check(switched.restaurantId === "R007" && switched.version === 7, "empty cart switch");
  await request(a, "cart", "DELETE", { version: 7 });
  await request(a, "auth/sign-out", "POST", {});
  console.log("PASS cart ownership, rejection, replacement, multi-item ETA, profile revalidation, removal and clearing");
}
main().catch(error => {
  const label = /^[a-zA-Z ]{1,30}$/.test(error.message) ? error.message : "failed";
  console.error("Commerce check failed at", step, label);
  process.exitCode = 1;
});
