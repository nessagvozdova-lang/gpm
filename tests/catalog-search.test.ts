import test from "node:test";
import assert from "node:assert/strict";
import { catalogSearchCategorySlugs as resolve } from "../src/lib/catalog-search";

test("category queries resolve singular, plural and all storefront languages", () => {
  for (const q of [
    "рюкзак",
    "рюкзаки",
    "РЮКЗАКИ",
    "backpack",
    "backpacks",
    "rucsacuri",
    "ghiozdane",
  ])
    assert.deepEqual(resolve(q), ["backpacks"], q);
  for (const q of [
    "чемодан",
    "чемоданы",
    "suitcases",
    "valiză",
    "valiza",
    "valize",
  ])
    assert.deepEqual(resolve(q), ["suitcases"], q);
  for (const q of ["сумка", "сумки", "bags", "geantă", "genti"])
    assert(resolve(q)?.includes("travel-bags"), q);
});
test("specific bag types and carry-on queries remain distinct", () => {
  assert.deepEqual(resolve("дорожные сумки"), ["travel-bags"]);
  assert.deepEqual(resolve("спортивные сумки"), ["sports-bags"]);
  assert.deepEqual(resolve("women’s bags"), ["womens-bags"]);
  for (const q of ["ручная кладь", "bagaj de mana", "carry-on", "carry–on"])
    assert.deepEqual(resolve(q), ["hand-luggage"]);
  assert.deepEqual(resolve("  РЮКЗАКИ!  "), ["backpacks"]);
});
test("new category names participate in matching, including translations", () => {
  const categories = [
    {
      slug: "city-bags",
      name: "City bags",
      nameRu: "Городские сумки",
      nameRo: "Genți de oraș",
    },
    { slug: "school", name: "School backpacks", nameRu: "Школьные рюкзаки" },
    { slug: "wheels", name: "Travel cases", nameRu: "Чемоданы на колесах" },
  ];
  assert(resolve("сумки", categories)?.includes("city-bags"));
  assert.deepEqual(resolve("рюкзаки", categories), ["backpacks", "school"]);
  assert.deepEqual(resolve("чемоданы", categories), ["suitcases", "wheels"]);
  assert.deepEqual(resolve("GENTI DE ORAS", categories), ["city-bags"]);
});
test("category names do not match unrelated products or substrings", () => {
  const categories = [
    { slug: "school", name: "School backpacks" },
    { slug: "travel-bags", name: "Travel bags" },
    { slug: "sports-bags", name: "Sports bags" },
  ];
  assert.deepEqual(resolve("рюкзаки", categories), ["backpacks", "school"]);
  assert.deepEqual(resolve("sports bags", categories), ["sports-bags"]);
  for (const q of [
    "",
    "   ",
    "Milano",
    "black backpack",
    "back",
    "xyz-no-product",
  ])
    assert.equal(resolve(q, categories), undefined, q);
});
