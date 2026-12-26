import { readFileSync } from "node:fs";
import { z } from "zod";
import { diets, type Dish, type Restaurant } from "../src/server/db/schema";

const label = z.string().min(1);
const rating = z.number().min(0).max(5);
const restaurantId = z.string().regex(/^R\d{3}$/);
const restaurant = z.strictObject({
  id: restaurantId, name: label, city: label, cuisine: label, description: label,
  lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180),
  rating, open_hours: label, is_open: z.boolean(), price_band: z.int().min(1).max(4),
});
const dish = z.strictObject({
  id: z.string().regex(/^D\d{4}$/), restaurant_id: restaurantId, name: label,
  veg_type: z.enum(diets), jain_friendly: z.boolean(), spice_level: z.int().min(0).max(5),
  allergens: z.array(label), price: z.int32().positive(), prep_minutes: z.int32().positive(), rating,
});

export function validateCatalog(rawRestaurants: unknown, rawDishes: unknown) {
  const restaurants: Restaurant[] = z.array(restaurant).length(120).parse(rawRestaurants);
  const dishes: Dish[] = z.array(dish).length(3000).parse(rawDishes);
  const counts = new Map(restaurants.map(r => [r.id, 0]));
  if (counts.size !== restaurants.length || new Set(dishes.map(d => d.id)).size !== dishes.length)
    throw new Error("Duplicate catalog ID");
  for (const row of dishes) {
    const count = counts.get(row.restaurant_id);
    if (count === undefined) throw new Error("Unknown restaurant for " + row.id);
    counts.set(row.restaurant_id, count + 1);
  }
  for (const [id, count] of counts)
    if (count !== 25) throw new Error("Expected 25 dishes for " + id);
  return { restaurants, dishes };
}

export function loadCatalog() {
  return validateCatalog(
    JSON.parse(readFileSync("data/raw/restaurants.json", "utf8")),
    JSON.parse(readFileSync("data/raw/dishes.json", "utf8")),
  );
}
