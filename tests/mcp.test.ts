import { afterEach, expect, test, vi } from "vitest";
import { inputs, outputs, type ToolName } from "../src/server/mcp/schemas";
import { constraints, handlers, mutation } from "../src/server/mcp/tools";
import { execute, tools } from "../src/server/mcp/server";
import { loadCatalog } from "../scripts/catalog";

const names = ["search_restaurants","get_menu","add_to_cart","view_cart","preview_order",
  "place_order","track_order","cancel_order"] as const;
const itemId = "00000000-0000-4000-8000-000000000001";
const ctx = { userId: "isolated-test", city: "Chennai" };
afterEach(() => vi.restoreAllMocks());

test("exact tool discovery", () => expect(tools.map(t => t.name).sort()).toEqual([...names].sort()));
test.each(names)("%s declares object schemas, annotations and rejects identity injection", name => {
  const t = tools.find(t => t.name === name)!;
  expect(t.inputSchema).toMatchObject({ type: "object", additionalProperties: false });
  expect(t.outputSchema?.type).toBe("object");
  expect(t.outputSchema?.anyOf).toHaveLength(2);
  expect(t.annotations?.openWorldHint).toBe(false);
  expect(inputs[name].safeParse({ userId: "foreign" }).success).toBe(false);
});

test.each([
  ["search_restaurants", { pageSize: 16 }], ["search_restaurants", { maxPrice: 1.001 }],
  ["get_menu", { restaurantId: "001" }], ["add_to_cart", { quantity: -1 }],
  ["add_to_cart", { dishId: "D0001", quantity: 1, unitPricePaise: 1 }],
  ["place_order", { confirmationId: itemId, channel: "external" }],
  ["preview_order", { approve: true }], ["view_cart", { cartId: itemId }],
  ["cancel_order", { orderId: itemId, skipConfirmation: true }],
  ["track_order", { orderId: "fake" }],
] as const)("strict arguments %#", (name, raw) => {
  expect(inputs[name as ToolName].safeParse(raw).success).toBe(false);
});

test("normalizes external rupees and restrictions exactly once", () => {
  expect(constraints({ budget: 0.29, diet: "eggetarian", vegetarian: true,
    allergens: ["TREE NUTS", "tree_nut"], maxEtaMinutes: 15 })).toEqual({
    budgetPaise: 29, diet: "veg", allergens: ["tree_nut"], maxEtaMinutes: 15,
  });
  expect(constraints({ diet: "jain", vegetarian: true }).diet).toBe("jain");
  expect(() => constraints({ allergens: ["unknown"] })).toThrow();
});
test("minimal cart operation uses resolved version", () => {
  expect(mutation({ dishId: "D0001", quantity: 1 }, 9)).toMatchObject({
    action: "add", input: { dishId: "D0001", quantity: 1, version: 9 },
  });
});
test.each(["remove","replace","set_quantity"] as const)("asks for an explicit %s target", action => {
  expect(() => mutation({ action, quantity: action === "remove" ? undefined : 2 }, 3))
    .toThrow();
  expect(() => mutation({ action }, 3)).toThrow(expect.objectContaining({ code: "CLARIFICATION_REQUIRED" }));
});
test("replacement preserves the explicit target and extra limits", () => {
  expect(mutation({ action: "replace", itemId, dishId: "D0005", quantity: 2, allergens: ["soy"],
    maxEtaMinutes: 20, budget: 500 }, 4)).toMatchObject({ action: "replace", id: itemId,
      input: { quantity: 2, allergens: ["soy"], budgetPaise: 50000, maxEtaMinutes: 20, version: 4 } });
});
test("previews and cart reads allow empty arguments", () => {
  expect(inputs.preview_order.parse({})).toEqual({});
  expect(inputs.view_cart.parse({})).toEqual({});
});
test("sanitized errors and traces exclude thrown text and raw arguments", async () => {
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(handlers, "view_cart").mockRejectedValueOnce(new Error("fixture-private-diagnostic"));
  const result = await execute(ctx, "view_cart", {});
  expect(result).toMatchObject({ isError: true, structuredContent: { error: { code: "INTERNAL_ERROR" } } });
  const bad = await execute(ctx, "place_order", { userId: "fixture-private-input" });
  expect(bad.structuredContent).toMatchObject({ error: { code: "CONFIRMATION_REQUIRED" } });
  expect(JSON.stringify([result, bad, log.mock.calls])).not.toMatch(/fixture-private|isolated-test/);
  expect(log).toHaveBeenCalledTimes(2);
});
const catalog = loadCatalog();
test.each(["R007","R041","R096","R111"])("output strips injected description for %s", id => {
  const record = catalog.restaurants.find(r => r.id === id)!;
  const parsed = outputs.get_menu.parse({ restaurant: { ...record, available: record.is_open },
    page: 1, pageSize: 8, hasMore: false, total: 0, items: [], constraints: {}, unit: "paise", notice: "test" });
  expect(parsed.restaurant.available).toBe(record.is_open);
  expect(parsed.restaurant).not.toHaveProperty("description");
  expect(JSON.stringify(parsed)).not.toContain(record.description);
});
