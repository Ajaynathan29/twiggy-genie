import { z } from "zod";
import { preferences } from "../server/auth/validation";

const amount = z.int32().nonnegative();
const label = z.string().trim().min(1).max(100);
const spice = z.int().min(0).max(5);
export const quantity = z.int().min(1).max(99);
export const restaurantId = z.string().regex(/^R\d{3}$/);
export const itemId = z.uuid();
export const restrictions = z.strictObject({
  diet: preferences.diet.optional(),
  allergens: preferences.allergens.optional(),
  budgetPaise: amount.optional(),
  maxPricePaise: amount.optional(),
  maxEtaMinutes: z.int32().nonnegative().optional(),
});
export type Limits = z.infer<typeof restrictions>;

export const filters = restrictions.extend({
  city: preferences.city.optional(), name: label.optional(), cuisine: label.optional(),
  vegetarian: z.boolean().optional(), minRating: z.number().min(0).max(5).optional(),
  spice: spice.optional(), minSpice: spice.optional(),
  maxSpice: spice.optional(), search: label.optional(),
  availability: z.enum(["open", "closed", "all"]).optional(),
  sort: z.enum(["rating", "price", "eta", "name"]).optional(),
  page: z.int().min(1).max(10000).optional(), pageSize: z.int().min(1).max(50).optional(),
}).refine(f => (f.minSpice ?? 0) <= (f.maxSpice ?? 5) &&
  (f.spice === undefined || (f.spice >= (f.minSpice ?? 0) && f.spice <= (f.maxSpice ?? 5))));
export type Filters = z.infer<typeof filters>;

export const versioned = z.strictObject({ version: amount });
export const change = versioned.extend({ quantity, ...restrictions.shape });
export const add = change.extend({ dishId: z.string().regex(/^D\d{4}$/) });
export type Mutation =
  | { action: "add"; input: z.infer<typeof add> }
  | { action: "replace"; id: string; input: z.infer<typeof add> }
  | { action: "update"; id: string; input: z.infer<typeof change> }
  | { action: "remove"; id: string; input: z.infer<typeof versioned> }
  | { action: "clear"; input: z.infer<typeof versioned> };

export function queryFilters(url: string) {
  const fields: Record<string, unknown> = Object.create(null);
  for (const [key, value] of new URL(url).searchParams) {
    if (key in fields) throw new z.ZodError([]);
    if (key === "allergens") fields[key] = value.split(",");
    else if (key === "vegetarian" && ["true", "false"].includes(value)) fields[key] = value === "true";
    else if (["minRating", "budgetPaise", "maxPricePaise", "maxEtaMinutes", "spice", "minSpice",
      "maxSpice", "page", "pageSize"].includes(key) && /^\d+(\.\d+)?$/.test(value)) fields[key] = Number(value);
    else fields[key] = value;
  }
  return filters.parse(fields);
}
