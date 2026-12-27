import type { Filters } from "../../schemas/commerce";
import type { Candidate } from "./catalog";

export function preferencesMissed(c: Candidate, f: Filters) {
  const misses: string[] = [];
  const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ").replace(/s$/, "");
  if (f.cuisine && normalize(c.restaurant.cuisine) !== normalize(f.cuisine)) misses.push("CUISINE");
  if (c.restaurant.rating < (f.minRating ?? 0)) misses.push("RATING");
  if ((f.spice !== undefined && c.spice !== f.spice) || c.spice < (f.minSpice ?? 0) ||
      c.spice > (f.maxSpice ?? 5)) misses.push("SPICE");
  return misses;
}

function rank(item: Candidate, f: Filters, budget: number, eta: number) {
  const misses = preferencesMissed(item, f);
  const extraPaise = Math.max(0, item.unitPricePaise - budget);
  const extraMinutes = Math.max(0, item.estimatedDeliveryMinutes - eta);
  const violatedLimits = [...(extraPaise ? ["BUDGET"] : []), ...(extraMinutes ? ["ETA"] : [])];
  const price = Math.max(0, 1 - item.unitPricePaise / Math.max(1, budget));
  const speed = Math.max(0, 1 - item.estimatedDeliveryMinutes / (Number.isFinite(eta) ? Math.max(1, eta) : 90));
  const rating = (item.rating + item.restaurant.rating) / 10;
  const score = 0.25 * price + 0.25 * speed + 0.3 * rating +
    (misses.includes("CUISINE") ? 0 : 0.1) + (misses.includes("SPICE") ? 0 : 0.1);
  const reasons = ["DIET_COMPATIBLE", "NO_MATCHING_DECLARED_ALLERGENS"];
  if (!extraPaise) reasons.push("WITHIN_BUDGET");
  if (!extraMinutes && Number.isFinite(eta)) reasons.push("WITHIN_ETA");
  if (item.restaurant.rating >= 4.5) reasons.push("HIGH_RESTAURANT_RATING");
  if (f.cuisine && !misses.includes("CUISINE")) reasons.push("CUISINE_MATCH");
  if ([f.spice, f.minSpice, f.maxSpice].some(v => v !== undefined) && !misses.includes("SPICE"))
    reasons.push("SPICE_MATCH");
  return { item, score: Number(score.toFixed(6)), reasons, violatedLimits,
    missedPreferences: misses, extraPaise, extraMinutes };
}

export function negotiate(items: Candidate[], f: Filters, budget: number, eta: number,
  excluded: Record<string, number>) {
  const ranked = items.map(item => rank(item, f, budget, eta)).sort((a, b) =>
    b.score - a.score || a.item.dishId.localeCompare(b.item.dishId));
  const exact = ranked.filter(r => !r.violatedLimits.length && !r.missedPreferences.length);
  const page = f.page ?? 1, size = f.pageSize ?? 5;
  const metadata = { budgetPaise: budget, maxEtaMinutes: f.maxEtaMinutes ?? null,
    notice: "Kitchen cross-contamination cannot be verified." };
  if (exact.length) return { ...metadata, status: "EXACT", total: exact.length, page, pageSize: size,
    items: exact.slice((page - 1) * size, page * size), alternatives: [] };
  if (!ranked.length) return { ...metadata, status: "NO_SAFE_ALTERNATIVE", items: [], alternatives: [],
    excluded, reason: Object.keys(excluded).length ? "UNAVAILABLE_OR_RESTRICTED" : "NO_CATALOGUE_MATCH" };

  // Keep the smallest adjustment in each category, preserving score order on ties.
  const cost = (r: typeof ranked[number]) => r.extraPaise / Math.max(1, budget) +
    r.extraMinutes / Math.max(1, eta);
  ranked.sort((a, b) => a.violatedLimits.length - b.violatedLimits.length ||
    cost(a) - cost(b) || a.missedPreferences.length - b.missedPreferences.length);
  const seen = new Set<string>();
  const alternatives = ranked.filter(r => {
    const key = r.violatedLimits.join(",");
    if (seen.has(key)) return false;
    if (ranked.some(other => other.extraPaise <= r.extraPaise && other.extraMinutes <= r.extraMinutes &&
      (other.extraPaise < r.extraPaise || other.extraMinutes < r.extraMinutes) &&
      other.missedPreferences.every(pref => r.missedPreferences.includes(pref)))) return false;
    seen.add(key);
    return true;
  }).map(r => ({ ...r, approvalRequired: true,
    explanation: [
      r.extraPaise && "Increase budget by " + r.extraPaise + " paise",
      r.extraMinutes && "Allow " + r.extraMinutes + " more minutes",
      r.missedPreferences.length && "Change preferences for " + r.missedPreferences.join(", "),
    ].filter(Boolean).join(". ") }));
  return { ...metadata, status: "ALTERNATIVES", items: [], alternatives };
}
