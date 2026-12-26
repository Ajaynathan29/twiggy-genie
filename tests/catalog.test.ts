import { expect, test } from "vitest";
import { loadCatalog, validateCatalog } from "../scripts/catalog";

test("loads v1 IDs, empty allergen lists and zero spice without coercion", () => {
  const { restaurants, dishes } = loadCatalog();
  expect(restaurants).toHaveLength(120);
  expect(dishes).toHaveLength(3000);
  expect(dishes.find(d => d.id === "D0001")).toMatchObject({ restaurant_id: "R001", allergens: [] });
  expect(dishes.some(d => d.spice_level === 0)).toBe(true);
});

test.each([
  [{ id: "D0002" }, /Duplicate/],
  [{ restaurant_id: "R999" }, /Unknown restaurant/],
  [{ restaurant_id: "R002" }, /25 dishes/],
  [{ spice_level: 6 }, /spice_level/],
  [{ price: 0 }, /price/],
  [{ allergens: null }, /allergens/],
])("rejects invalid dish %j", (change, reason) => {
  const { restaurants, dishes } = loadCatalog();
  Object.assign(dishes[0], change);
  expect(() => validateCatalog(restaurants, dishes)).toThrow(reason);
});
