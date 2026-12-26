import { expect, test } from "vitest";
import { evaluationInput, profileInput, references } from "../src/server/auth/validation";
import { bearerDigest, createToken } from "../src/server/auth/tokens";
import { rupeesToPaise } from "../src/server/money";

const input = { diet: "veg", city: "Chennai", allergens: ["peanut"], budget: 500 };
const valid = { diet: "veg", city: "Chennai", allergens: [], address: "Example street",
  latitude: 13, longitude: 80, default_budget_paise: 0 };

test("profile is strict and retains a zero budget", () => {
  expect(profileInput.parse(valid)).toEqual(valid);
});

test.each([{ diet: "egg" }, { city: "Kolkata" }, { userId: "another" }, { address: " " },
  { latitude: 91 }, { longitude: -181 }, { default_budget_paise: -1 }, { default_budget_paise: 0.5 },
  { allergens: ["unknown"] }])("rejects invalid profile %j", change => {
  expect(profileInput.safeParse({ ...valid, ...change }).success).toBe(false);
});

test.each(["veg", "eggetarian", "jain", "nonveg"])("accepts %s in both domains", diet => {
  expect(profileInput.parse({ ...valid, diet }).diet).toBe(diet);
  expect(evaluationInput.parse({ ...input, diet })).toMatchObject({
    diet, default_budget_paise: 50000, address: null, latitude: references.Chennai[0], longitude: references.Chennai[1],
  });
});

test("normalizes and deduplicates allergens", () => {
  expect(evaluationInput.parse({ ...input, allergens: [" Tree Nuts ", "tree-nut", "peanuts", "PEANUT"] })
    .allergens).toEqual(["tree_nut", "peanut"]);
});

test.each([{ budget: -1 }, { budget: 1.234 }, { budget: 21474836.48 }, { budget: "500" },
  { budget: undefined }, { city: "unknown" }, { diet: "egg" }, { allergens: ["unknown"] },
  { email: "another@example.invalid" }])("rejects invalid evaluation %j", change => {
  expect(evaluationInput.safeParse({ ...input, ...change }).success).toBe(false);
});

test.each([[0, 0], [0.29, 29], [1.1, 110], [343, 34300], [21474836.47, 2147483647]])(
  "converts %s exactly to paise", (amount, expected) => {
    expect(rupeesToPaise(amount)).toBe(expected);
    expect(evaluationInput.parse({ ...input, budget: amount }).default_budget_paise).toBe(expected);
  });

test.each(["", "Basic abc", "Bearer short", "Bearer " + "a".repeat(44), "Bearer " + "!".repeat(43)])(
  "rejects absent or malformed authorization %#", value => {
    expect(bearerDigest(new Headers(value ? { authorization: value } : {}))).toBeNull();
  });

test("only the digest is included in a persistence record", () => {
  const { token, record } = createToken("fixture");
  expect(JSON.stringify(record).includes(token)).toBe(false);
  expect(bearerDigest(new Headers({ authorization: "Bearer " + token })) === record.tokenHash).toBe(true);
});
