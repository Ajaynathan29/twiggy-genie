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

test.each([
  [{ id: "R002" }, /Duplicate/],
  [{ lat: 91 }, /lat/],
  [{ lng: -181 }, /lng/],
  [{ rating: 5.1 }, /rating/],
  [{ price_band: 5 }, /price_band/],
  [{ is_open: "true" }, /is_open/],
])("rejects invalid restaurant %j", (change, reason) => {
  const { restaurants, dishes } = loadCatalog();
  Object.assign(restaurants[0], change);
  expect(() => validateCatalog(restaurants, dishes)).toThrow(reason);
});

test("requires complete v1 inputs and whole rupees", () => {
  const { restaurants, dishes } = loadCatalog();
  expect(() => validateCatalog(restaurants.slice(1), dishes)).toThrow();
  expect(() => validateCatalog(restaurants, dishes.slice(1))).toThrow();
  dishes[0].price = 99.99;
  expect(() => validateCatalog(restaurants, dishes)).toThrow(/price/);
});
