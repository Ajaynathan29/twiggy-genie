import { z } from "zod";
import { add, filters, itemId, quantity, restaurantId, versioned } from "../../schemas/commerce";
import { limitConsent, placement } from "../../schemas/orders";
import { orderStatuses, profileDiets } from "../db/schema";

const rupees = z.number().min(0).max(21474836.47).refine(n => /^\d+(\.\d{1,2})?$/.test(String(n)))
  .describe("INR rupees, up to two decimal places");
const restrict = {
  diet: z.enum(profileDiets).optional(),
  allergens: z.array(z.string().max(64)).max(32).optional().describe("Additional exclusions, never removes profile allergies"),
  budget: rupees.optional(), maxPrice: rupees.optional(), maxEtaMinutes: filters.shape.maxEtaMinutes,
};
const f = filters.shape;
export const search = z.strictObject({
  recommend: z.boolean().optional().describe("Request ranked dish recommendations with quantified alternatives"),
  ...restrict, city: f.city, name: f.name, cuisine: f.cuisine, search: f.search,
  vegetarian: f.vegetarian, minRating: f.minRating,
  spice: f.spice, minSpice: f.minSpice, maxSpice: f.maxSpice, availability: f.availability,
  sort: f.sort, page: f.page, pageSize: z.int().min(1).max(15).optional(),
});
export const menu = search.omit({ recommend: true }).extend({ restaurantId });
export const edit = z.strictObject({
  ...restrict,
  action: z.enum(["add","set_quantity","replace","remove","clear"]).optional().describe("Defaults to add"),
  dishId: add.shape.dishId.optional().describe("Dish to add, or new dish for replacement"),
  quantity: quantity.optional(), version: versioned.shape.version.optional(),
  itemId: itemId.optional().describe("Cart line UUID from view_cart, required to edit an existing line"),
});
export const preview = z.strictObject({
  ...restrict, version: versioned.shape.version.optional(),
  approveLimits: limitConsent.optional().describe("Only after explicit approval. Supply alone. Amounts here are integer paise."),
});
export const inputs = {
  search_restaurants: search, get_menu: menu, add_to_cart: edit, view_cart: z.strictObject({}),
  preview_order: preview, place_order: placement, track_order: z.strictObject({ orderId: z.uuid() }),
  cancel_order: z.strictObject({ orderId: z.uuid() }),
};
export type ToolName = keyof typeof inputs;

const number = z.int().nonnegative();
const unit = z.literal("paise");
const store = z.object({ id: restaurantId, name: z.string(), city: z.string(), cuisine: z.string(),
  rating: z.number(), available: z.boolean() });
const dish = z.object({ dishId: add.shape.dishId, name: z.string(), vegType: z.enum(["veg","egg","nonveg"]),
  allergens: z.array(z.string()), jainFriendly: z.boolean(), unitPricePaise: number });
const option = dish.extend({ rating: z.number(), spice: number, prepMinutes: number,
  estimatedDeliveryMinutes: number, eligible: z.boolean(), unit });
const limits = z.object({ budgetPaise: number, maxPricePaise: number.optional(), maxEtaMinutes: number.optional(),
  diet: z.enum(profileDiets), allergens: z.array(z.string()).optional() });
const page = { page: number, pageSize: number, total: number, hasMore: z.boolean(), unit,
  constraints: z.object(restrict), notice: z.string() };
const purchase = dish.extend({ quantity, lineSubtotalPaise: number });
const cart = z.object({
  version: number, restaurant: store.nullable(), items: z.array(purchase.extend({ itemId,
    eligible: z.boolean(), policyCode: z.string() })), unit,
  totalPaise: number, subtotalPaise: number, estimatedDeliveryMinutes: number.nullable(),
  limits, eligible: z.boolean(), issues: z.array(z.string()), budgetPaise: number,
  remainingPaise: number, excessPaise: number, budgetDecision: z.string(),
  additionalApproval: z.string().nullable(), confirmationRequired: z.boolean(),
});
const summary = z.object({
  confirmationId: z.uuid(), expiresAt: z.iso.datetime(), cartVersion: number, restaurant: store,
  state: z.enum(["LIMIT_PENDING","PREVIEWED"]), items: z.array(purchase), unit,
  totalPaise: number, formattedTotal: z.string(), estimatedDeliveryMinutes: number,
  delivery: z.object({ city: z.string(), simulated: z.boolean() }),
  limits, proposedLimits: z.object({ budgetPaise: number, maxEtaMinutes: number.nullable() }).nullable(),
  limitsApproved: z.boolean(), requiresConfirmation: z.literal(true),
  requiresAdditionalConfirmation: z.boolean(), warnings: z.array(z.string()),
  code: z.literal("LIMIT_APPROVAL_REQUIRED").optional(), nextAction: z.string().optional(),
});
const status = z.enum(orderStatuses);
const tracking = z.object({
  orderId: z.uuid(), status, cancellable: z.boolean(), cancelledAt: z.iso.datetime().nullable(),
  restaurant: store.pick({ id: true, name: true }), totalPaise: number, unit, simulated: z.literal(true),
  createdAt: z.iso.datetime(), estimatedDeliveryMinutes: number, estimatedDeliveryAt: z.iso.datetime(),
  nextTransitionAt: z.iso.datetime().nullable(), items: z.array(purchase),
  events: z.array(z.object({ status, previous: status.nullable(), at: z.iso.datetime(), source: z.string() })),
});
export const outputs = {
  search_restaurants: z.object({ ...page, items: z.array(z.object({ restaurant: store, example: option, matchingDishes: number })),
    recommendations: z.array(option.extend({ restaurant: store, extraPaise: number, extraMinutes: number,
      missed: z.array(z.string()) })).optional() }),
  get_menu: z.object({ ...page, restaurant: store, items: z.array(option) }),
  add_to_cart: z.union([cart, summary]), view_cart: cart, preview_order: summary,
  place_order: z.union([
    z.object({ orderId: z.uuid(), createdAt: z.iso.datetime(), totalPaise: number, unit }),
    z.object({ code: z.literal("ADDITIONAL_CONFIRMATION_REQUIRED"), confirmationId: z.uuid(),
      challengeId: z.uuid(), totalPaise: number, unit, expiresAt: z.iso.datetime(), nextAction: z.string() }),
  ]),
  track_order: tracking, cancel_order: tracking,
} satisfies Record<ToolName, z.ZodType>;
export const failure = z.strictObject({ error: z.strictObject({
  code: z.string(), message: z.string(), retryable: z.boolean(), nextAction: z.string().optional(),
}) });
