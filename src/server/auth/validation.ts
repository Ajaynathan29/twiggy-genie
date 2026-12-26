import { z } from "zod";
import { cities, profileDiets } from "../db/identity";
import { rupeesToPaise } from "../money";

export const references = {
  Bengaluru: [12.9716, 77.5946], Mumbai: [19.076, 72.8777],
  Delhi: [28.6139, 77.209], Hyderabad: [17.385, 78.4867],
  Chennai: [13.0827, 80.2707], Pune: [18.5204, 73.8567],
} satisfies Record<typeof cities[number], [number, number]>;

export const allergen = z.string().max(64)
  .transform(s => s.trim().toLowerCase().replace(/[\s-]+/g, "_").replace(/^(peanut|tree_nut|egg)s$/, "$1"))
  .pipe(z.enum(["gluten", "tree_nut", "peanut", "soy", "dairy", "egg", "shellfish"]));

export const preferences = {
  diet: z.enum(profileDiets),
  city: z.enum(cities),
  allergens: z.array(allergen).max(32).transform(items => [...new Set(items)]),
};

export const profileInput = z.strictObject({
  ...preferences,
  address: z.string().trim().min(1).max(500),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  default_budget_paise: z.int32().nonnegative(),
});

export const evaluationInput = z.strictObject({
  ...preferences,
  budget: z.number().min(0).max(21474836.47)
    .refine(n => /^\d+(\.\d{1,2})?$/.test(String(n))).transform(rupeesToPaise),
}).transform(({ city, budget, ...rest }) => {
  const [latitude, longitude] = references[city];
  return { ...rest, city, latitude, longitude, address: null, default_budget_paise: budget };
});
