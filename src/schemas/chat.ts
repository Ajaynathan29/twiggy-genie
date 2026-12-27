import { z } from "zod";
import { quantity } from "./commerce";
import { search, outputs } from "../server/mcp/schemas";

export const category = z.enum(["limits", "purchase", "high", "cancel"]);
const control = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("add"),
    dishId: z.string().regex(/^D\d{4}$/),
    version: z.int32().nonnegative(),
  }),
  z.strictObject({
    action: z.literal("edit"),
    itemId: z.uuid(),
    quantity: z.int().min(0).max(99),
    version: z.int32().nonnegative(),
  }),
  z.strictObject({ action: z.literal("cancel"), orderId: z.uuid() }),
]);
export const chat = z
  .strictObject({
    conversationId: z.uuid().optional(),
    clientMessageId: z.uuid(),
    control: control.optional(),
    message: z
      .string()
      .trim()
      .min(1)
      .max(1200)
      .regex(/^(?![\s\S]*(?:bearer\s+|AIza[\w-]{20}|genie\.[\w-]+\.|[\w-]{43}))/i)
      .optional(),
    button: z.strictObject({ kind: category, requestId: z.uuid(), approve: z.boolean() }).optional(),
  })
  .refine(
    (v) =>
      [v.message, v.button, v.control].filter(Boolean).length === 1 &&
      (!(v.button || v.control?.action === "add") || !!v.conversationId),
  );
export type Chat = z.infer<typeof chat>;
export const criteria = search
  .omit({ recommend: true, vegetarian: true, sort: true, availability: true, page: true, pageSize: true })
  .extend({
    allergens: z
      .array(z.enum(["peanut", "tree_nut", "egg", "soy", "shellfish", "gluten", "dairy"]))
      .max(7)
      .optional(),
  });
export const intent = criteria.extend({
  action: z.enum([
    "find",
    "show",
    "menu",
    "add",
    "set_quantity",
    "replace",
    "remove",
    "cart",
    "checkout",
    "track",
    "cancel",
    "usual",
    "clarify",
  ]),
  quantity: quantity.optional(),
  selection: z.int().min(1).max(15).optional(),
  orderId: z.uuid().optional(),
  cheaper: z.boolean().optional(),
  milder: z.boolean().optional(),
  sameRestaurant: z.boolean().optional(),
  language: z.enum(["en", "hi"]).optional(),
});
export type Intent = z.infer<typeof intent>;
export type Card = NonNullable<z.infer<typeof outputs.search_restaurants>["recommendations"]>[number];
export type Preview = z.infer<typeof outputs.preview_order>;
export type Context = {
  state?:
    | "IDLE"
    | "CLARIFYING"
    | "RECOMMENDING"
    | "CART_EDITING"
    | "LIMIT_APPROVAL_PENDING"
    | "AWAITING_CONFIRMATION"
    | "AWAITING_HIGH_VALUE_CONFIRMATION"
    | "ORDER_PLACED"
    | "TRACKING"
    | "ERROR"
    | "CANCEL_PENDING";
  filters?: z.infer<typeof criteria>;
  cards?: Card[];
  selected?: Card;
  orderId?: string;
  pending?: { kind: z.infer<typeof category>; requestId: string; preview?: Preview; challengeId?: string };
  clarification?: string;
  language?: Intent["language"];
  swap?: { itemId: string; version: number };
};
