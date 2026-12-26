import type { Limits } from "../../schemas/commerce";
import { allergen } from "../auth/validation";
import type { Dish, profiles } from "../db/schema";
import { rupeesToPaise } from "../money";
import { CommerceError } from "../commerce/errors";

export type Profile = Pick<typeof profiles.$inferSelect, "diet" | "allergens" | "city" | "latitude" |
  "longitude" | "default_budget_paise">;
const order = ["jain", "veg", "eggetarian", "nonveg"] as const;

export function tighten(a: Limits, b: Limits): Limits {
  const result: Limits = {};
  if (a.diet || b.diet) {
    const rank = Math.min(order.indexOf(a.diet ?? "nonveg"), order.indexOf(b.diet ?? "nonveg"));
    if (rank < 0) throw new CommerceError("DIET_CONFLICT");
    result.diet = order[rank];
  }
  const combined = [...(a.allergens ?? []), ...(b.allergens ?? [])];
  if (combined.length) result.allergens = [...new Set(combined.map(name => allergen.parse(name)))].sort();
  for (const key of ["budgetPaise", "maxPricePaise", "maxEtaMinutes"] as const) {
    if (a[key] !== undefined || b[key] !== undefined)
      result[key] = Math.min(a[key] ?? Infinity, b[key] ?? Infinity);
  }
  return result;
}

export function effective(profile: Profile, request: Limits) {
  if (!order.includes(profile.diet)) throw new CommerceError("DIET_CONFLICT");
  if (!Array.isArray(profile.allergens)) throw new CommerceError("ALLERGEN_UNKNOWN");
  return tighten({ diet: profile.diet, allergens: profile.allergens.map(a => allergen.parse(a)),
    budgetPaise: profile.default_budget_paise }, request);
}

// Names can veto a match, never grant permission or supply instructions.
const warnings: [string, RegExp][] = [
  ["shellfish", /\b(prawns?|shrimp|crabs?|lobster)\b/i],
  ["egg", /\b(eggs?|omelette)\b/i],
  ["dairy", /\b(paneer|milk|butter|cream|cheese|ghee|curd|yogurt|rasmalai|makhani|gulab jamun|custard)\b/i],
  ["peanut", /\b(peanuts?|groundnuts?)\b/i],
  ["tree_nut", /\b(almonds?|cashews?|pistachios?|walnuts?|tree nuts?)\b/i],
  ["gluten", /\b(wheat|rava|pav|paratha|bhature|gluten)\b/i],
  ["soy", /\b(soy|soya|tofu)\b/i],
];

export function safety(d: Dish, limits: Limits) {
  const declared = Array.isArray(d.allergens) ? d.allergens.map(x => allergen.safeParse(x).data) : [undefined];
  if (declared.includes(undefined)) return { allowed: false, code: "ALLERGEN_UNKNOWN" } as const;
  const avoid = limits.allergens ?? [];
  if (avoid.some(a => declared.includes(a) || (a === "egg" && d.veg_type === "egg") ||
      warnings.some(([key, re]) => a === key && re.test(d.name))))
    return { allowed: false, code: "ALLERGEN_CONFLICT" } as const;
  const veg = d.veg_type === "veg";
  const meat = /\b(chicken|mutton|fish|prawns?|crab|shrimp|meat|beef|pork|lamb|rogan josh)\b/i;
  const inconsistent = (d.jain_friendly && !veg) ||
    (veg && (declared.includes("egg") || /\beggs?\b/i.test(d.name))) ||
    (d.veg_type !== "nonveg" && (declared.includes("shellfish") || meat.test(d.name)));
  const compatible = limits.diet === "jain" ? veg && d.jain_friendly === true :
    limits.diet === "veg" ? veg :
    limits.diet === "eggetarian" ? veg || d.veg_type === "egg" :
    limits.diet === "nonveg" && ["veg", "egg", "nonveg"].includes(d.veg_type);
  return compatible && !inconsistent ? { allowed: true, code: "COMPATIBLE" } as const :
    { allowed: false, code: "DIET_CONFLICT" } as const;
}

function paise(n: number) {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError("Invalid monetary amount");
  return n;
}

export function linePrice(rupees: number, quantity: number) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99)
    throw new CommerceError("INVALID_QUANTITY");
  const unitPricePaise = rupeesToPaise(rupees);
  return { unitPricePaise, quantity, lineSubtotalPaise: paise(unitPricePaise * quantity) };
}

export function calculateCartTotals(lines: { lineSubtotalPaise: number }[], budgetPaise: number) {
  paise(budgetPaise);
  const totalPaise = lines.reduce((sum, l) => paise(sum + paise(l.lineSubtotalPaise)), 0);
  const excessPaise = Math.max(0, totalPaise - budgetPaise);
  const highValue = totalPaise > 200000;
  return { unit: "paise", subtotalPaise: totalPaise, totalPaise, budgetPaise,
    remainingPaise: Math.max(0, budgetPaise - totalPaise), excessPaise,
    budgetDecision: excessPaise ? "BUDGET_EXCEEDED" : "WITHIN_BUDGET",
    confirmationRequired: true,
    additionalApproval: highValue ? "HIGH_VALUE_RECONFIRMATION_REQUIRED" : null };
}
