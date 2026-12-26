import { isDeepStrictEqual } from "node:util";
import type { confirmations, profiles } from "../db/schema";
import type { Preview, Proposal } from "../../schemas/orders";
import { tighten } from "../policies/engine";
import { assessCart, proposeTransition } from "./cart";
import type { Row } from "./catalog";
import { CommerceError } from "./errors";

type State = Parameters<typeof assessCart>[0];
type Confirmation = typeof confirmations.$inferSelect;
export function seconds(key: string, fallback: number) {
  const value = Number(process.env[key] ?? fallback);
  if (!Number.isInteger(value) || value < 1 || value > 86400) throw new RangeError("Invalid timing setting");
  return value;
}

export function quote(state: State, rows: Map<string, Row>, profile: typeof profiles.$inferSelect,
  request: Preview = {}, operation: Proposal | null = null) {
  if (request.version !== undefined && request.version !== state.version)
    throw new CommerceError("CART_VERSION_CONFLICT", 409);
  const view = operation ? proposeTransition(state, operation, rows, profile).view :
    assessCart({ ...state, limits: tighten(state.limits, request) }, rows, profile);
  if (!view.items.length || !view.delivery) throw new CommerceError("EMPTY_CART", 409);
  const restaurant = view.items[0].restaurant;
  if (profile.city !== restaurant.city) throw new CommerceError("DELIVERY_LOCATION_CHANGED", 409);
  const unsafe = view.issues.find(code => code !== "BUDGET_EXCEEDED" && code !== "ETA_EXCEEDED");
  if (unsafe) throw new CommerceError(unsafe);
  const { totalPaise, budgetPaise } = view.totals;
  if (totalPaise > 2147483647) throw new CommerceError("BUDGET_EXCEEDED");
  const eta = view.delivery.estimatedDeliveryMinutes;
  const maxEta = view.limits.maxEtaMinutes;
  const proposedLimits = view.issues.length ? {
    budgetPaise: Math.max(budgetPaise, totalPaise),
    maxEtaMinutes: maxEta === undefined ? null : Math.max(maxEta, eta),
  } : null;
  const { city, address, latitude, longitude, diet, allergens, default_budget_paise } = profile;
  return {
    request, operation, restaurant, totalPaise, estimatedDeliveryMinutes: eta,
    location: { city, address, latitude, longitude },
    preferences: { diet, allergens, default_budget_paise, revision: profile.updatedAt.toISOString() },
    limits: view.limits, proposedLimits,
    items: view.items.map(({ dishId, name, quantity, unitPricePaise, lineSubtotalPaise,
      vegType, jainFriendly, allergens }) => ({ dishId, name, quantity, unitPricePaise,
        lineSubtotalPaise, vegType, jainFriendly, allergens })),
  };
}
export type Snapshot = ReturnType<typeof quote>;

export function compareQuote(before: Snapshot, current: Snapshot) {
  if (!isDeepStrictEqual(before.location, current.location))
    throw new CommerceError("DELIVERY_LOCATION_CHANGED", 409);
  if (before.items.some((line, i) => line.dishId === current.items[i]?.dishId &&
      line.unitPricePaise !== current.items[i]?.unitPricePaise))
    throw new CommerceError("PRICE_CHANGED", 409);
  if (!isDeepStrictEqual(before, current)) throw new CommerceError("CONFIRMATION_INVALIDATED", 409);
}

export function checkActive(c: Pick<Confirmation, "expiresAt" | "state" | "version" | "cartId">,
  cart: { id: string; version: number }, now: Date) {
  if (c.expiresAt <= now) throw new CommerceError("CONFIRMATION_EXPIRED", 410);
  if (c.state === "INVALIDATED" || c.version !== cart.version || c.cartId !== cart.id)
    throw new CommerceError("CONFIRMATION_INVALIDATED", 409);
}

export function approvalStep(c: Pick<Confirmation, "state" | "highValue" | "challengeId" | "channel">,
  action: "approve" | "place", challengeId?: string) {
  if (c.state === "LIMIT_PENDING") throw new CommerceError("LIMIT_APPROVAL_REQUIRED", 409);
  if (c.state === "READY_TO_PLACE" && !challengeId) return action === "place" ? "place" : "ready";
  if (c.channel === "browser" && action === "place") throw new CommerceError("CONFIRMATION_REQUIRED", 409);
  if (c.state === "AWAITING_ADDITIONAL_APPROVAL") {
    if (!challengeId) return "challenge";
    if (challengeId !== c.challengeId) throw new CommerceError("ADDITIONAL_CONFIRMATION_REQUIRED", 409);
  } else if (c.state !== "PREVIEWED" || challengeId) throw new CommerceError("INVALID_CONFIRMATION", 409);
  else if (c.highValue) return "challenge";
  return action === "approve" ? "ready" : "place";
}
