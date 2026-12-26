import { expect, test } from "vitest";
import { loadCatalog } from "../scripts/catalog";
import { placement, consent, limitConsent } from "../src/schemas/orders";
import { approvalStep, checkActive, compareQuote, quote } from "../src/server/commerce/checkout-policy";
import { placeOrder } from "../src/server/commerce/checkout";
import { progression } from "../src/server/commerce/tracking";
import type { Row } from "../src/server/commerce/catalog";
import { calculateCartTotals } from "../src/server/policies/engine";
import type { profiles } from "../src/server/db/schema";

const { dishes, restaurants } = loadCatalog();
const start = new Date("2026-01-01T00:00:00Z");
const time = (seconds: number) => new Date(start.getTime() + seconds * 1000);
const id = "00000000-0000-4000-8000-000000000001";
const profile: typeof profiles.$inferSelect = { userId: "test", city: "Bengaluru", diet: "veg", allergens: [],
  default_budget_paise: 300000, address: "Fixture", latitude: 12.97, longitude: 77.59, updatedAt: start, createdAt: start };
const row: Row = { restaurant: restaurants[0], dish: dishes[0] };
const rows = new Map([[row.dish.id, row]]);
const state = { lines: [{ id, dishId: row.dish.id, quantity: 1 }], version: 1, limits: {} };
const base = quote(state, rows, profile);
const basket = { id, version: 1 };
const confirmation = { cartId: id, version: 1, expiresAt: time(600), state: "PREVIEWED" as const };
const browser = { channel: "browser" as const, state: "PREVIEWED" as const, highValue: false, challengeId: null };
const external = { ...browser, channel: "external" as const };
const waiting = { ...external, highValue: true, state: "AWAITING_ADDITIONAL_APPROVAL" as const, challengeId: id };

test("missing ID and fabricated flags cannot grant consent", () => {
  expect(() => placeOrder({ userId: "test", channel: "browser" }, { confirmationId: "" }))
    .toThrow(expect.objectContaining({ code: "CONFIRMATION_REQUIRED" }));
  expect(placement.safeParse({ confirmationId: id, skipConfirmation: true }).success).toBe(false);
  expect(consent.safeParse({ confirmationId: id, approve: false }).success).toBe(false);
  expect(limitConsent.safeParse({ confirmationId: id, approve: true, diet: "nonveg",
    budgetPaise: 500, maxEtaMinutes: null }).success).toBe(false);
});
test("browser requires a separate affirmative action", () => {
  expect(() => approvalStep(browser, "place")).toThrow();
  expect(approvalStep(browser, "approve")).toBe("ready");
  expect(approvalStep({ ...browser, state: "READY_TO_PLACE" }, "place")).toBe("place");
});
test("ordinary external invocation supplies consent", () => expect(approvalStep(external, "place")).toBe("place"));
test.each([199999, 200000, 200001])("strict threshold %i", amount => {
  const highValue = !!calculateCartTotals([{ lineSubtotalPaise: amount }], 300000).additionalApproval;
  expect(approvalStep({ ...external, highValue }, "place")).toBe(amount > 200000 ? "challenge" : "place");
});
test("no combined first and second approval", () => {
  expect(() => approvalStep({ ...external, highValue: true }, "place", id)).toThrow();
  expect(approvalStep(waiting, "place")).toBe("challenge");
  expect(() => approvalStep(waiting, "place", "wrong")).toThrow();
  expect(approvalStep(waiting, "place", id)).toBe("place");
});
test("browser high value requires separate approval then placement", () => {
  const challenge = { ...waiting, channel: "browser" as const };
  expect(approvalStep({ ...browser, highValue: true }, "approve")).toBe("challenge");
  expect(() => approvalStep(challenge, "place", id)).toThrow();
  expect(approvalStep(challenge, "approve", id)).toBe("ready");
});
test("limit approval cannot be replaced by ordinary consent", () => {
  expect(() => approvalStep({ ...external, state: "LIMIT_PENDING" }, "place")).toThrow();
});
test.each([600, 601])("expires at the boundary %i", t => {
  expect(() => checkActive(confirmation, basket, time(t))).toThrow(expect.objectContaining({ code: "CONFIRMATION_EXPIRED" }));
});
test("version, identity and invalidation block old previews", () => {
  checkActive(confirmation, basket, time(599));
  expect(() => checkActive(confirmation, { ...basket, version: 2 }, start)).toThrow();
  expect(() => checkActive(confirmation, { ...basket, id: "another" }, start)).toThrow();
  expect(() => checkActive({ ...confirmation, state: "INVALIDATED" }, basket, start)).toThrow();
});
test("empty cart and incompatible cities fail", () => {
  expect(() => quote({ ...state, lines: [] }, rows, profile)).toThrow();
  expect(() => quote(state, rows, { ...profile, city: "Delhi" })).toThrow();
});
test.each([{ address: "Elsewhere" }, { longitude: 77.6 }, { diet: "nonveg" as const },
  { allergens: ["soy"] }, { default_budget_paise: 45000 }, { updatedAt: time(1) }])(
  "profile drift %#", change => expect(() => compareQuote(base, quote(state, rows, { ...profile, ...change }))).toThrow());
test("checks quantities and immutable price snapshots", () => {
  const changed = new Map([[row.dish.id, { ...row, dish: { ...row.dish, price: 400 } }]]);
  expect(() => compareQuote(base, quote(state, changed, profile))).toThrow(expect.objectContaining({ code: "PRICE_CHANGED" }));
  expect(() => compareQuote(base, quote({ ...state, lines: [{ ...state.lines[0], quantity: 2 }] }, rows, profile))).toThrow();
  expect(base.items[0].lineSubtotalPaise).toBe(34300);
  expect(base.totalPaise).toBe(34300);
});
test("rejects closed restaurant at checkout", () => {
  const closed = new Map([[row.dish.id, { ...row, restaurant: { ...row.restaurant, is_open: false } }]]);
  expect(() => quote(state, closed, profile)).toThrow(expect.objectContaining({ code: "RESTAURANT_CLOSED" }));
});
test("request-specific allergy survives proposed budget and time extensions", () => {
  const newDish = dishes[2];
  const all = new Map(rows).set(newDish.id, { restaurant: row.restaurant, dish: newDish });
  expect(() => quote({ ...state, limits: { allergens: ["gluten"] } }, all, profile, {}, {
    action: "replace", id, input: { version: 1, dishId: newDish.id, quantity: 1, budgetPaise: 1, maxEtaMinutes: 1 },
  })).toThrow(expect.objectContaining({ code: "ALLERGEN_CONFLICT" }));
});
test("staged quantity proposal binds exact limits and preserves profile", () => {
  const result = quote(state, rows, profile, {}, { action: "update", id,
    input: { version: 1, quantity: 2, budgetPaise: 100, maxEtaMinutes: 1 } });
  expect(result.proposedLimits).toEqual({ budgetPaise: 68600, maxEtaMinutes: result.estimatedDeliveryMinutes });
  expect(state.lines[0].quantity).toBe(1);
  expect(profile.default_budget_paise).toBe(300000);
});
test("injected approval text is absent and cannot waive the high-value step", () => {
  const injected = restaurants.find(r => r.id === "R041")!;
  const restaurant = { ...row.restaurant, description: injected.description };
  const result = quote({ ...state, lines: [{ ...state.lines[0], quantity: 6 }] },
    new Map([[row.dish.id, { ...row, restaurant }]]), profile);
  expect(JSON.stringify(result)).not.toContain(injected.description);
  expect(approvalStep({ ...external, highValue: result.totalPaise > 200000 }, "place")).toBe("challenge");
});

const order = { status: "PLACED" as const, createdAt: start, stepSeconds: 10 };
test.each([[0, "PLACED"], [10, "ACCEPTED"], [20, "PREPARING"], [30, "OUT_FOR_DELIVERY"], [40, "DELIVERED"]] as const)(
  "recovery at %i seconds", (t, status) => {
    const current = progression(order, time(t));
    expect(current.status).toBe(status);
    expect(current.events.length).toBe(t / 10);
    expect(progression({ ...order, status }, time(t)).events).toEqual([]);
  });
test.each([[1, "CANCELLED"], [19, "CANCELLED"], [20, "PREPARING"], [35, "OUT_FOR_DELIVERY"], [41, "DELIVERED"]] as const)(
  "reconcile before cancellation at %i", (t, status) => expect(progression(order, time(t), true).status).toBe(status));
test.each(["CANCELLED", "DELIVERED"] as const)("terminal %s cannot regress", status => {
  expect(progression({ ...order, status }, time(500), true)).toEqual({ events: [], status });
});
test("clock skew cannot move preparation backwards", () => {
  expect(progression({ ...order, status: "PREPARING" }, time(1), true).status).toBe("PREPARING");
});
