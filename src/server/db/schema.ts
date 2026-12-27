import { user } from "./identity";
import { sql } from "drizzle-orm";
import {
  boolean, check, doublePrecision, index, integer, pgTable, text, timestamp, uuid, uniqueIndex, jsonb,
} from "drizzle-orm/pg-core";

export const diets = ["veg", "egg", "nonveg"] as const;

export const restaurants = pgTable("restaurants", {
  id: text().primaryKey(),
  name: text().notNull(),
  city: text().notNull(),
  cuisine: text().notNull(),
  description: text().notNull(),
  lat: doublePrecision().notNull(),
  lng: doublePrecision().notNull(),
  rating: doublePrecision().notNull(),
  open_hours: text().notNull(),
  is_open: boolean().notNull(),
  price_band: integer().notNull(),
}, (t) => [
  check("valid_location", sql`${t.lat} between -90 and 90 and ${t.lng} between -180 and 180`),
  check("restaurant_rating", sql`${t.rating} between 0 and 5`),
  check("valid_band", sql`${t.price_band} between 1 and 4`),
  index("restaurants_city_open_cuisine_idx").on(t.city, t.is_open, t.cuisine),
]);

export const dishes = pgTable("dishes", {
  id: text().primaryKey(),
  restaurant_id: text().notNull().references(() => restaurants.id, { onDelete: "restrict" }),
  name: text().notNull(),
  veg_type: text({ enum: diets }).notNull(),
  jain_friendly: boolean().notNull(),
  spice_level: integer().notNull(),
  allergens: text().array().notNull(),
  price: integer().notNull(), // Whole INR in the v1 dataset.
  prep_minutes: integer().notNull(),
  rating: doublePrecision().notNull(),
}, (t) => [
  check("valid_diet", sql`${t.veg_type} in ('veg', 'egg', 'nonveg')`),
  check("valid_spice", sql`${t.spice_level} between 0 and 5`),
  check("positive_price", sql`${t.price} > 0`),
  check("positive_prep", sql`${t.prep_minutes} > 0`),
  check("dish_rating", sql`${t.rating} between 0 and 5`),
  index("dishes_menu_idx").on(t.restaurant_id, t.veg_type, t.price),
]);

export type Restaurant = typeof restaurants.$inferSelect;
export type Dish = typeof dishes.$inferSelect;

export * from "./identity";

const cartTimes = () => ({
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull().$onUpdate(() => new Date()),
});

export const carts = pgTable("carts", {
  id: uuid().defaultRandom().primaryKey(),
  userId: text("user_id").notNull().unique().references(() => user.id),
  restaurantId: text("restaurant_id").references(() => restaurants.id),
  version: integer().default(0).notNull(),
  restrictions: jsonb().notNull().default({}),
  ...cartTimes(),
}, t => [check("cart_version", sql`${t.version} >= 0`)]);

export const cartItems = pgTable("cart_items", {
  id: uuid().defaultRandom().primaryKey(),
  cartId: uuid("cart_id").notNull().references(() => carts.id),
  dishId: text("dish_id").notNull().references(() => dishes.id),
  quantity: integer().notNull(),
  ...cartTimes(),
}, t => [
  uniqueIndex("cart_dish_idx").on(t.cartId, t.dishId),
  check("cart_quantity", sql`${t.quantity} between 1 and 99`),
]);

const instant = (key: string) => timestamp(key, { withTimezone: true });
const key = () => uuid().defaultRandom().primaryKey();
const owner = () => text("user_id").notNull().references(() => user.id);

export const conversations = pgTable("conversations", {
  id: key(), userId: owner(), context: jsonb().notNull().default({}),
  active: uuid(), updatedAt: instant("updated_at").notNull().defaultNow(),
}, t => [index("conversation_owner").on(t.userId, t.updatedAt)]);

export const turns = pgTable("chat_turns", {
  id: key(), userId: owner(), clientId: uuid("client_id").notNull(),
  conversationId: uuid("conversation_id").notNull().references(() => conversations.id),
  message: text().notNull(), reply: text(), createdAt: instant("created_at").notNull().defaultNow(),
}, t => [
  uniqueIndex("chat_once").on(t.userId, t.clientId),
  index("chat_recent").on(t.conversationId, t.createdAt),
  index("chat_rate").on(t.userId, t.createdAt),
]);
const store = () => text("restaurant_id").notNull().references(() => restaurants.id);
const approvalStates = ["LIMIT_PENDING", "PREVIEWED", "AWAITING_ADDITIONAL_APPROVAL",
  "READY_TO_PLACE", "INVALIDATED", "CONSUMED"] as const;

export const confirmations = pgTable("order_confirmations", {
  id: key(), userId: owner(), restaurantId: store(),
  cartId: uuid("cart_id").notNull().references(() => carts.id),
  version: integer("cart_version").notNull(),
  channel: text({ enum: ["browser", "external"] }).notNull(),
  snapshot: jsonb().notNull(),
  totalPaise: integer("total_paise").notNull(),
  state: text({ enum: approvalStates }).notNull(),
  highValue: boolean("high_value").notNull(),
  challengeId: uuid("challenge_id"),
  limitsApprovedAt: instant("limits_approved_at"),
  approvedAt: instant("approved_at"),
  additionalApprovedAt: instant("additional_approved_at"),
  expiresAt: instant("expires_at").notNull(),
  consumedAt: instant("consumed_at"),
  createdAt: instant("created_at").notNull().defaultNow(),
}, t => [
  index("confirmation_cart_idx").on(t.cartId, t.version),
  check("confirmation_amount", sql`${t.totalPaise} > 0 AND ${t.highValue} = (${t.totalPaise} > 200000)`),
  check("confirmation_state", sql`${t.state} in ('LIMIT_PENDING','PREVIEWED','AWAITING_ADDITIONAL_APPROVAL','READY_TO_PLACE','INVALIDATED','CONSUMED')`),
  check("confirmation_consent", sql`${t.state} <> 'CONSUMED' OR (${t.consumedAt} IS NOT NULL AND ${t.approvedAt} IS NOT NULL AND (NOT ${t.highValue} OR ${t.additionalApprovedAt} IS NOT NULL))`),
]);

export const orderStatuses = ["PLACED","ACCEPTED","PREPARING","OUT_FOR_DELIVERY","DELIVERED","CANCELLED"] as const;
export const orders = pgTable("orders", {
  id: key(), userId: owner(), restaurantId: store(),
  restaurantName: text("restaurant_name").notNull(),
  confirmationId: uuid("confirmation_id").notNull().unique().references(() => confirmations.id),
  status: text({ enum: orderStatuses }).notNull(),
  totalPaise: integer("total_paise").notNull(),
  location: jsonb().notNull(),
  eta: integer("estimated_delivery_minutes").notNull(),
  stepSeconds: integer("step_seconds").notNull(),
  cancelledAt: instant("cancelled_at"),
  ...cartTimes(),
}, t => [
  index("order_history_idx").on(t.userId, t.createdAt, t.id),
  check("order_positive", sql`${t.totalPaise} > 0 AND ${t.eta} > 0 AND ${t.stepSeconds} > 0`),
  check("order_status", sql`${t.status} IN ('PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED')`),
  check("order_cancelled", sql`(${t.status} = 'CANCELLED') = (${t.cancelledAt} IS NOT NULL)`),
]);

const orderRef = () => uuid("order_id").notNull().references(() => orders.id);
export const orderItems = pgTable("order_items", {
  id: key(), orderId: orderRef(),
  dishId: text("dish_id").notNull().references(() => dishes.id),
  name: text().notNull(),
  quantity: integer().notNull(),
  unitPricePaise: integer("unit_price_paise").notNull(),
  lineSubtotalPaise: integer("line_subtotal_paise").notNull(),
  vegType: text("veg_type").notNull(),
  jainFriendly: boolean("jain_friendly").notNull(),
  allergens: text().array().notNull(),
}, t => [
  uniqueIndex("purchase_line_idx").on(t.orderId, t.dishId),
  check("purchase_amount", sql`${t.quantity} between 1 and 99 AND ${t.unitPricePaise} > 0 AND ${t.lineSubtotalPaise} = ${t.quantity} * ${t.unitPricePaise}`),
]);

export const orderEvents = pgTable("order_events", {
  id: key(), orderId: orderRef(),
  previous: text({ enum: orderStatuses }),
  status: text({ enum: orderStatuses }).notNull(),
  at: instant("event_at").notNull(),
  source: text().notNull(),
}, t => [
  uniqueIndex("order_event_once_idx").on(t.orderId, t.status),
  check("event_transition", sql`case ${t.status}
    when 'PLACED' then ${t.previous} is null
    when 'ACCEPTED' then ${t.previous} is not distinct from 'PLACED'
    when 'PREPARING' then ${t.previous} is not distinct from 'ACCEPTED'
    when 'OUT_FOR_DELIVERY' then ${t.previous} is not distinct from 'PREPARING'
    when 'DELIVERED' then ${t.previous} is not distinct from 'OUT_FOR_DELIVERY'
    when 'CANCELLED' then coalesce(${t.previous} in ('PLACED','ACCEPTED'),false)
    else false end`),
]);
