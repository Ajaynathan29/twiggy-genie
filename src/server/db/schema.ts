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
