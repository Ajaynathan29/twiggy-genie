import { eq } from "drizzle-orm";
import { filters, restaurantId as restaurantKey, type Filters } from "../../schemas/commerce";
import { getDb } from "../db";
import { dishes, profiles, restaurants, type Dish, type Restaurant } from "../db/schema";
import { effective, linePrice, safety, tighten, type Profile } from "../policies/engine";
import { delivery } from "./delivery";
import { CommerceError } from "./errors";
import { negotiate, preferencesMissed } from "./recommendations";

export const restaurantFields = {
  id: restaurants.id, name: restaurants.name, city: restaurants.city, cuisine: restaurants.cuisine,
  lat: restaurants.lat, lng: restaurants.lng, is_open: restaurants.is_open, rating: restaurants.rating,
};
export const shoppingProfile = {
  diet: profiles.diet, allergens: profiles.allergens, city: profiles.city,
  latitude: profiles.latitude, longitude: profiles.longitude, default_budget_paise: profiles.default_budget_paise,
};
type Store = Pick<Restaurant, keyof typeof restaurantFields>;
export type Row = { restaurant: Store; dish: Dish };
export type Mode = "restaurants" | "menu" | "recommendations";

export function publicStore(r: Store) {
  return { id: r.id, name: r.name, city: r.city, cuisine: r.cuisine, rating: r.rating, available: r.is_open };
}

export function estimate(r: Store, profile: Profile, times: number[]) {
  return delivery({ latitude: r.lat, longitude: r.lng }, profile, times);
}

export function project(row: Row, profile: Profile) {
  const { restaurant: r, dish: d } = row;
  return {
    restaurant: publicStore(r), dishId: d.id, name: d.name, rating: d.rating,
    vegType: d.veg_type, jainFriendly: d.jain_friendly, spice: d.spice_level,
    allergens: d.allergens, unitPricePaise: linePrice(d.price, 1).unitPricePaise, unit: "paise",
    ...estimate(r, profile, [d.prep_minutes]),
  };
}
export type Candidate = ReturnType<typeof project>;
const includes = (text: string, part?: string) => !part || text.toLowerCase().includes(part.toLowerCase());
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;

function page<T>(items: T[], f: Filters) {
  const page = f.page ?? 1, pageSize = f.pageSize ?? 20;
  const start = (page - 1) * pageSize;
  return { items: items.slice(start, start + pageSize), page, pageSize, total: items.length,
    hasMore: items.length > start + pageSize };
}

export function discover(rows: Row[], profile: Profile, f: Filters, mode: Mode) {
  const limits = effective(profile, tighten(f, f.vegetarian ? { diet: "veg" } : {}));
  const budget = Math.min(limits.budgetPaise!, f.maxPricePaise ?? Infinity);
  const eta = limits.maxEtaMinutes ?? Infinity;
  const availability = mode === "recommendations" ? "open" : f.availability ?? (mode === "menu" ? "all" : "open");
  const candidates: Candidate[] = [];
  const excluded: Record<string, number> = {};
  for (const row of rows) {
    const { restaurant: r, dish: d } = row;
    if (r.id !== d.restaurant_id || (f.city && r.city !== f.city) ||
        !includes(r.name, f.name) || !(includes(d.name, f.search) || includes(r.name, f.search) ||
        includes(r.cuisine, f.search))) continue;
    if (availability !== "all" && r.is_open !== (availability === "open")) {
      excluded.AVAILABILITY = (excluded.AVAILABILITY ?? 0) + 1;
      continue;
    }
    const result = safety(d, limits);
    if (!result.allowed) {
      excluded[result.code] = (excluded[result.code] ?? 0) + 1;
      continue;
    }
    candidates.push(project(row, profile));
  }
  if (mode === "recommendations") return negotiate(candidates, f, budget, eta, excluded);
  const matches = candidates.filter(c => c.unitPricePaise <= budget && c.estimatedDeliveryMinutes <= eta &&
    !preferencesMissed(c, f).length);
  matches.sort((a, b) => {
    const by = f.sort === "price" ? a.unitPricePaise - b.unitPricePaise :
      f.sort === "eta" ? a.estimatedDeliveryMinutes - b.estimatedDeliveryMinutes :
      f.sort === "name" ? compare(mode === "menu" ? a.name : a.restaurant.name, mode === "menu" ? b.name : b.restaurant.name) :
      mode === "menu" ? b.rating - a.rating : b.restaurant.rating - a.restaurant.rating;
    return by || compare(a.restaurant.id, b.restaurant.id) || compare(a.dishId, b.dishId);
  });
  if (mode === "menu") return { ...page(matches, f), restaurant: publicStore(rows[0].restaurant) };
  const groups = new Map<string, { restaurant: Candidate["restaurant"]; example: Candidate; matchingDishes: number }>();
  for (const item of matches) {
    const previous = groups.get(item.restaurant.id);
    if (previous) previous.matchingDishes++;
    else groups.set(item.restaurant.id, { restaurant: item.restaurant, example: item, matchingDishes: 1 });
  }
  return page([...groups.values()], f);
}

export async function catalog(userId: string, mode: Mode, input: Filters, id?: string) {
  const f = filters.parse(input);
  if (mode === "menu") restaurantKey.parse(id);
  if (mode === "recommendations" && (f.sort || (f.availability && f.availability !== "open")))
    throw new CommerceError("INVALID_INPUT", 400);
  const db = getDb();
  const [profile] = await db.select(shoppingProfile).from(profiles).where(eq(profiles.userId, userId));
  if (!profile) throw new CommerceError("PROFILE_REQUIRED", 409);
  const rows = await db.select({ restaurant: restaurantFields, dish: dishes }).from(restaurants)
    .innerJoin(dishes, eq(restaurants.id, dishes.restaurant_id))
    .where(mode === "menu" ? eq(restaurants.id, id!) : eq(restaurants.city, f.city ?? profile.city));
  if (mode === "menu" && !rows.length) throw new CommerceError("RESTAURANT_NOT_FOUND", 404);
  return discover(rows, profile, f, mode);
}
