import { z } from "zod";
import { restrictions, type Mutation } from "../../schemas/commerce";
import { catalog, type Candidate } from "../commerce/catalog";
import { getCart, mutateDeliveryCart } from "../commerce/cart";
import { approveLimits, placeOrder, previewOrder } from "../commerce/checkout";
import { cancelOrder, trackOrder } from "../commerce/tracking";
import { CommerceError } from "../commerce/errors";
import { rupeesToPaise } from "../money";
import { inputs, type ToolName } from "./schemas";

export type Context = { userId: string; city: string; channel?: "external" | "browser" };
const actor = ({ userId, channel = "external" }: Context) => ({ userId, channel });
const money = (v?: number) => v === undefined ? undefined : rupeesToPaise(v);
type Search = z.infer<typeof inputs.search_restaurants>;
type Edit = z.infer<typeof inputs.add_to_cart>;
type Preview = z.infer<typeof inputs.preview_order>;

export function constraints(input: Search) {
  const { diet, allergens, budget, maxEtaMinutes, vegetarian } = input;
  return restrictions.parse({
    diet: vegetarian && diet !== "jain" ? "veg" : diet, allergens,
    budgetPaise: money(budget), maxPricePaise: money(input.maxPrice), maxEtaMinutes,
  });
}

async function browse(ctx: Context, input: Search, restaurantId?: string) {
  const { budget, maxPrice, recommend, ...rest } = input;
  const limits = constraints(input);
  const result = await catalog(ctx.userId, restaurantId ? "menu" : recommend ? "recommendations" : "restaurants", {
    ...rest, ...limits, allergens: limits.allergens, pageSize: rest.pageSize ?? 8,
  }, restaurantId);
  const option = (c: Candidate) => ({ ...c, eligible: c.restaurant.available && c.restaurant.city === ctx.city });
  const common = { unit: "paise", notice: "Eligibility uses declared data. Kitchen cross-contamination cannot be verified.",
    constraints: { diet: limits.diet, allergens: limits.allergens, budget, maxPrice, maxEtaMinutes: limits.maxEtaMinutes } };
  if ("restaurant" in result) return { ...result, ...common, items: result.items.map(option) };
  if ("hasMore" in result) return { ...result, ...common,
    items: result.items.map(entry => ({ ...entry, example: option(entry.example) })) };
  const ranked = [...result.items, ...result.alternatives];
  return { ...common, page: 1, pageSize: rest.pageSize ?? 8, hasMore: false,
    total: ranked.length, items: [], recommendations: ranked.map(r => ({
      ...option(r.item), restaurant: r.item.restaurant, extraPaise: r.extraPaise,
      extraMinutes: r.extraMinutes, missed: r.missedPreferences,
    })) };
}

function basket(cart: Awaited<ReturnType<typeof getCart>>, ctx: Context) {
  const restaurant = cart.items[0]?.restaurant ?? null;
  const local = !restaurant || restaurant.city === ctx.city;
  return { ...cart.totals, version: cart.version, restaurant,
    items: cart.items.map(i => ({ ...i, itemId: i.id, policyCode: i.policy.code,
      eligible: local && i.restaurant.available && i.policy.allowed })),
    estimatedDeliveryMinutes: cart.delivery?.estimatedDeliveryMinutes ?? null,
    eligible: local && cart.eligible, limits: cart.limits,
    issues: local ? cart.issues : [...cart.issues, "DELIVERY_LOCATION_CHANGED"] };
}

function summary(value: Awaited<ReturnType<typeof previewOrder>>) {
  return { ...value, unit: "paise", ...(value.state === "LIMIT_PENDING" && {
    code: "LIMIT_APPROVAL_REQUIRED",
    nextAction: "Show proposed limits. Only after separate consent call preview_order with approveLimits. Nothing was ordered.",
  }) };
}

export function mutation(args: Edit, version: number): Mutation {
  const { action = "add", itemId, dishId, quantity } = args;
  if (action === "clear" || action === "remove") {
    if (Object.keys(args).some(k => !["action","itemId","version"].includes(k)) || (action === "clear" && itemId))
      throw new CommerceError("INVALID_INPUT", 400);
    if (action === "clear") return { action, input: { version } };
    if (!itemId) throw new CommerceError("CLARIFICATION_REQUIRED", 400);
    return { action, id: itemId, input: { version } };
  }
  if (action !== "add" && !itemId) throw new CommerceError("CLARIFICATION_REQUIRED", 400);
  if (action === "add" && itemId || action === "set_quantity" && dishId)
    throw new CommerceError("INVALID_INPUT", 400);
  if (quantity === undefined && action === "set_quantity") throw new CommerceError("INVALID_QUANTITY", 400);
  const base = { ...constraints(args), version, quantity: quantity ?? 1 };
  if (action === "set_quantity") return { action: "update", id: itemId!, input: base };
  if (!dishId) throw new CommerceError("INVALID_INPUT", 400);
  const input = { ...base, dishId };
  return action === "replace" ? { action, id: itemId!, input } : { action, input };
}

async function changeCart(ctx: Context, args: Edit) {
  const op = mutation(args, args.version ?? (await getCart(ctx.userId)).version);
  try {
    return basket(await mutateDeliveryCart(ctx.userId, op), ctx);
  } catch (e) {
    if (e instanceof CommerceError && (e.code === "BUDGET_EXCEEDED" || e.code === "ETA_EXCEEDED") &&
        op.action !== "clear" && op.action !== "remove") {
      return summary(await previewOrder(actor(ctx), {}, op));
    }
    throw e;
  }
}

async function preview(ctx: Context, args: Preview) {
  if (args.approveLimits) {
    if (Object.keys(args).length !== 1) throw new CommerceError("INVALID_INPUT", 400);
    const approved = await approveLimits(actor(ctx), args.approveLimits);
    if (!("items" in approved)) throw new CommerceError("INTERNAL_ERROR", 500);
    return summary(approved);
  }
  const limits = constraints(args);
  // Omit undefined keys so stored JSONB compares identically during placement.
  return summary(await previewOrder(actor(ctx), JSON.parse(JSON.stringify({ ...limits, version: args.version }))));
}

type Handlers = { [K in ToolName]: (ctx: Context, args: z.infer<typeof inputs[K]>) => Promise<unknown> };
export const handlers: Handlers = {
  search_restaurants: (ctx, args) => browse(ctx, args),
  get_menu: (ctx, { restaurantId, ...args }) => browse(ctx, args, restaurantId),
  add_to_cart: changeCart,
  view_cart: async ctx => basket(await getCart(ctx.userId), ctx),
  preview_order: preview,
  place_order: async (ctx, args) => {
    const result = await placeOrder(actor(ctx), args);
    return { ...result, unit: "paise", ...("challengeId" in result && {
      nextAction: "Show this total and wait for a separate affirmative action before submitting the challenge.",
    }) };
  },
  track_order: async (ctx, args) => ({ ...await trackOrder(ctx.userId, args.orderId), unit: "paise", simulated: true }),
  cancel_order: async (ctx, args) => ({ ...await cancelOrder(ctx.userId, args.orderId), unit: "paise", simulated: true }),
};
