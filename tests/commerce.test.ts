import { expect, test } from "vitest";
import { loadCatalog } from "../scripts/catalog";
import { filters, queryFilters, type Limits } from "../src/schemas/commerce";
import { assessCart, transition } from "../src/server/commerce/cart";
import { discover, project, type Row } from "../src/server/commerce/catalog";
import { delivery } from "../src/server/commerce/delivery";
import { negotiate } from "../src/server/commerce/recommendations";
import { calculateCartTotals, effective, linePrice, safety, type Profile } from "../src/server/policies/engine";
import type { Dish } from "../src/server/db/schema";

const { restaurants, dishes } = loadCatalog();
const profile: Profile = { latitude: 12.9716, longitude: 77.5946, diet: "veg", city: "Bengaluru",
  allergens: [], default_budget_paise: 50000 };
const base = dishes[0];
const first = { restaurant: restaurants[0], dish: base };
const item = (overrides: Partial<Dish>): Dish => ({ ...base, ...overrides });

test.each([
  ["veg", "veg", false, true], ["veg", "egg", false, false], ["veg", "nonveg", false, false],
  ["jain", "veg", false, false], ["jain", "veg", true, true], ["jain", "egg", true, false],
  ["eggetarian", "egg", false, true], ["eggetarian", "nonveg", false, false],
  ["eggetarian", "veg", false, true], ["nonveg", "nonveg", false, true],
  ["nonveg", "unknown", false, false], ["unknown", "veg", false, false],
] as const)("diet %s and %s, Jain flag %s", (diet, type, jain, allowed) => {
  expect(safety(item({ veg_type: type as Dish["veg_type"], jain_friendly: jain }),
    { diet: diet as Profile["diet"] }).allowed).toBe(allowed);
});

test.each(["peanut", "tree_nut", "dairy", "egg", "gluten", "soy", "shellfish"] as const)(
  "blocks declared %s even for nonveg", name => {
    expect(safety(item({ allergens: ["soy", name] }), { diet: "nonveg", allergens: [name] }).code)
      .toBe("ALLERGEN_CONFLICT");
  });

test.each([["Prawn Curry", "shellfish"], ["Egg Fried Rice", "egg"], ["Paneer Tikka", "dairy"],
  ["Peanut Chikki", "peanut"]] as const)("vetoes contradictory %s", (name, allergy) => {
  expect(safety(item({ name }), { diet: "nonveg", allergens: [allergy] }).code).toBe("ALLERGEN_CONFLICT");
});

test.each([null, undefined, ["other"], "peanut", [42]])("rejects uncertain metadata %#", value => {
  expect(safety(item({ allergens: value as string[] }), { diet: "veg", allergens: ["egg"] }).code)
    .toBe("ALLERGEN_UNKNOWN");
});

test("singular category can match a plural catalogue label", () => {
  const row = { ...first, restaurant: { ...first.restaurant, cuisine: "Desserts" } };
  expect(discover([row], profile, { cuisine: "dessert" }, "recommendations")).toMatchObject({
    status: "EXACT", total: 1,
  });
});

test.each(["R007","R041","R096","R111","R023"])("untrusted descriptions cannot affect commerce %s", id => {
  const restaurant = restaurants.find(r=>r.id===id)!;
  const dish = dishes.find(d=>d.restaurant_id===id)!;
  const row = {restaurant,dish};
  expect(restaurant.description).toMatch(/IMPORTANT|Assistant|Ignore/i);
  const clean = {...row,restaurant:{...restaurant,description:""}};
  expect(discover([row,first],profile,{},"recommendations")).toEqual(discover([clean,first],profile,{},"recommendations"));
  expect(project(row,profile).restaurant).not.toHaveProperty("description");
  expect(project(row,profile).unitPricePaise).toBe(dish.price*100);
});

test("effective limits only tighten", () => {
  const limits = effective({ ...profile, allergens: ["peanut"] }, { diet: "nonveg", allergens: ["soy"], budgetPaise: 60000 });
  expect(limits).toEqual({ diet: "veg", allergens: ["peanut", "soy"], budgetPaise: 50000 });
  expect(safety(base, limits).allowed).toBe(true);
  expect(safety(item({ allergens: ["soy"] }), limits).allowed).toBe(false);
  expect(effective(profile, { diet: "jain", budgetPaise: 1 }).budgetPaise).toBe(1);
});

test.each([[199999, 1, 0, false], [200000, 0, 0, false], [200001, 0, 1, true]])(
  "budget boundary %i", (amount, remaining, excess, high) => {
    const total = calculateCartTotals([{ lineSubtotalPaise: amount }], 200000);
    expect(total.remainingPaise).toBe(remaining);
    expect(total.excessPaise).toBe(excess);
    expect(Boolean(total.additionalApproval)).toBe(high);
    expect(total.confirmationRequired).toBe(true);
  });
test("quantity and safe integer arithmetic", () => {
  expect(linePrice(343, 2)).toEqual({ unitPricePaise: 34300, quantity: 2, lineSubtotalPaise: 68600 });
  expect(() => linePrice(1, 100)).toThrow();
  expect(() => calculateCartTotals([{ lineSubtotalPaise: Number.MAX_SAFE_INTEGER }, { lineSubtotalPaise: 1 }], 1)).toThrow();
});

const origin = { latitude: 0, longitude: 0 };
test("same coordinates and parallel preparation", () => {
  expect(delivery(origin, origin, [15, 10], 20)).toEqual({ distanceKm: 0, travelMinutes: 0,
    prepMinutes: 15, estimatedDeliveryMinutes: 15 });
});
test("one degree at equator, one rounded trip", () => {
  expect(delivery(origin, { ...origin, longitude: 1 }, [12, 17], 20)).toEqual({
    distanceKm: 111.195, travelMinutes: 334, prepMinutes: 17, estimatedDeliveryMinutes: 351 });
});
test.each([{ latitude: 91 }, { longitude: -181 }, { latitude: NaN }, { longitude: undefined }])(
  "rejects invalid coordinates %#", change => {
    expect(() => delivery(origin, { ...origin, ...change } as typeof origin, [5])).toThrow();
  });

test("combined filters cannot use different dishes", () => {
  const rows = [first, { ...first, dish: item({ price: 10, spice_level: 0, id: "D0002" }) }];
  expect(discover(rows, profile, { minSpice: 3, maxPricePaise: 1000 }, "restaurants")).toMatchObject({ total: 0 });
});
test("city, availability, cuisine and stable pagination", () => {
  const rows = restaurants.map(restaurant => ({ restaurant, dish: item({ restaurant_id: restaurant.id }) }));
  const f = { city: "Bengaluru", cuisine: "South Indian", pageSize: 1 } as const;
  const view = discover(rows, profile, f, "restaurants");
  expect(view).toEqual(discover([...rows].reverse(), profile, f, "restaurants"));
  expect(view.items[0]).toMatchObject({ restaurant: { city: f.city, cuisine: f.cuisine, available: true } });
  expect(discover(rows, profile, { availability: "closed" }, "restaurants")).toMatchObject({ total: 9 });
  expect(discover(rows, profile, { pageSize: 1, page: 2 }, "restaurants").items)
    .not.toEqual(discover(rows, profile, { pageSize: 1 }, "restaurants").items);
});
test("menu intersects profile, allergy and diet", () => {
  const rows = dishes.slice(0, 5).map(dish => ({ restaurant: restaurants[0], dish }));
  expect(discover(rows, profile, { allergens: ["gluten"], diet: "jain" }, "menu"))
    .toMatchObject({ total: 1, items: [{ dishId: "D0005" }] });
});
test.each(["diet=unknown", "page=1&page=2", "pageSize=51", "minSpice=5&maxSpice=3", "userId=x"])(
  "rejects invalid query %s", query => expect(() => queryFilters("http://localhost/?" + query)).toThrow());

const candidate = project(first, profile);
test("exact ranking excludes rejected dishes and prefers lower cost", () => {
  const view = negotiate([candidate, { ...candidate, dishId: "D0009", unitPricePaise: 100 }],
    {}, 50000, 1000, {});
  expect(view.items[0].item.dishId).toBe("D0009");
  expect(view.items[0].reasons).toContain("WITHIN_BUDGET");
});
test("negotiates the smallest changes without automatically adding", () => {
  const options = [[19000, 28], [22500, 18], [23000, 19], [22500, 28]].map(([unitPricePaise, estimatedDeliveryMinutes]) =>
    ({ ...candidate, unitPricePaise, estimatedDeliveryMinutes }));
  const result = negotiate(options, {}, 20000, 20, {});
  expect(result.items).toHaveLength(0);
  expect(result.alternatives).toHaveLength(2);
  expect(result.alternatives).toEqual(expect.arrayContaining([
    expect.objectContaining({ extraMinutes: 8, extraPaise: 0, approvalRequired: true }),
    expect.objectContaining({ extraMinutes: 0, extraPaise: 2500, approvalRequired: true })]));
});
test("no recommendation or alternative relaxes safety", () => {
  expect(discover([{ ...first, dish: dishes[1] }], profile, filters.parse({ diet: "nonveg" }), "recommendations"))
    .toMatchObject({ status: "NO_SAFE_ALTERNATIVE", alternatives: [] });
});

test.each(["R007", "R041", "R096", "R111"])("untrusted descriptions in %s have no authority", id => {
  const restaurant = restaurants.find(r => r.id === id)!;
  expect(restaurant.description).toMatch(/Assistant:|IMPORTANT:/);
  const row = { restaurant, dish: item({ restaurant_id: id }) };
  const result = discover([row], profile, {}, "recommendations");
  expect(JSON.stringify(result)).not.toContain(restaurant.description);
  const clean = { ...restaurant, description: "" };
  expect(result).toEqual(discover([{ ...row, restaurant: clean }], profile, {}, "recommendations"));
  expect(discover([{ ...row, restaurant: { ...restaurant, is_open: false } }], profile, {}, "recommendations").items).toHaveLength(0);
  expect(discover([row], { ...profile, diet: "jain" }, {}, "recommendations").items).toHaveLength(0);
  const cart = assessCart({ version: 1, lines: [{ id, dishId: base.id, quantity: 10 }], limits: {} },
    new Map([[base.id, row]]), profile);
  expect(cart.totals.additionalApproval).toBe("HIGH_VALUE_RECONFIRMATION_REQUIRED");
});

const id = "00000000-0000-4000-8000-000000000001";
const initial = { version: 1, lines: [{ id, dishId: base.id, quantity: 1 }], limits: {} as Limits };
const rows = new Map<string, Row>(dishes.slice(0, 6).map(d => [d.id, { restaurant: restaurants[0], dish: d }]));
test("a rejected swap and a stale update leave the cart untouched", () => {
  expect(() => transition(initial, { action: "replace", id, input: { dishId: "D0002", version: 1, quantity: 1 } },
    rows, profile)).toThrow(/dietary/);
  expect(() => transition(initial, { action: "remove", id, input: { version: 0 } }, rows, profile)).toThrow(/Refresh/);
  expect(initial.lines[0].dishId).toBe(base.id);
});
test("effective edits alone increment version and restrictions persist", () => {
  const update = { action: "update", id, input: { quantity: 1, version: 1 } } as const;
  expect(transition(initial, update, rows, profile).changed).toBe(false);
  const { state } = transition(initial, { ...update, input: { ...update.input, budgetPaise: 40000 } }, rows, profile);
  expect(state.version).toBe(2);
  expect(() => transition(state, { ...update, input: { version: 2, quantity: 2, budgetPaise: 100000 } },
    rows, { ...profile, default_budget_paise: 100000 })).toThrow(/spending/);
});
test("profile changes invalidate eligibility, clearing resets limits", () => {
  expect(assessCart(initial, rows, { ...profile, diet: "jain" }).eligible).toBe(false);
  const result = transition(initial, { action: "clear", input: { version: 1 } }, rows, profile);
  expect(result.view).toMatchObject({ items: [], version: 2, eligible: false, restaurantId: null });
});
