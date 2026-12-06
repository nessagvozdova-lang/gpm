const categoryTerms = [
  {
    slugs: ["backpacks"],
    terms:
      "рюкзак|рюкзаки|рюкзака|рюкзаков|рюкзаком|рюкзаками|backpack|backpacks|rucksack|rucksacks|rucsac|rucsacuri|rucsace|ghiozdan|ghiozdane",
  },
  {
    slugs: ["suitcases"],
    terms:
      "чемодан|чемоданы|чемодана|чемоданов|чемоданом|чемоданами|suitcase|suitcases|valiză|valize|troler|trolere|geamantan|geamantane",
  },
  {
    slugs: ["travel-bags", "sports-bags", "womens-bags", "mens-bags"],
    terms:
      "сумка|сумки|сумку|сумок|сумкой|сумками|сумочка|сумочки|bag|bags|handbag|handbags|geantă|genți",
  },
  {
    slugs: ["travel-bags"],
    terms:
      "дорожная сумка|дорожные сумки|travel bag|travel bags|geantă de călătorie|genți de călătorie",
  },
  {
    slugs: ["sports-bags"],
    terms:
      "спортивная сумка|спортивные сумки|для спорта|sport bag|sport bags|sports bag|sports bags|for sports|geantă sport|genți sport|geantă de sport|genți de sport|pentru sport",
  },
  {
    slugs: ["womens-bags"],
    terms:
      "женская сумка|женские сумки|women's bag|women's bags|geantă pentru femei|genți pentru femei",
  },
  {
    slugs: ["mens-bags"],
    terms:
      "мужская сумка|мужские сумки|men's bag|men's bags|geantă pentru bărbați|genți pentru bărbați",
  },
  {
    slugs: ["hand-luggage"],
    terms:
      "ручная кладь|ручную кладь|hand luggage|carry-on|carry on|bagaj de mână",
  },
  {
    slugs: ["accessories"],
    terms: "аксессуар|аксессуары|accessory|accessories|accesoriu|accesorii",
  },
];

type SearchCategory = {
  slug: string;
  name: string;
  nameRu?: string | null;
  nameRo?: string | null;
  nameEn?: string | null;
};

function normalizeCategoryTerm(term: string) {
  return term
    .toLowerCase()
    .trim()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/ё/gu, "е")
    .replace(/’/gu, "'")
    .replace(/[‐‑–—-]/gu, " ")
    .replace(/[.!?,]+$/u, "")
    .trim()
    .replace(/\s+/gu, " ");
}

const normalizedGroups = categoryTerms.map(({ slugs, terms }) => ({
  slugs,
  terms: terms.split("|").map(normalizeCategoryTerm),
}));

/** Resolve category names without relying on a word appearing in product copy. */
export function catalogSearchCategorySlugs(
  search: string,
  categories: SearchCategory[] = [],
) {
  const term = normalizeCategoryTerm(search);
  if (!term) return undefined;
  const group = normalizedGroups.find(({ terms }) => terms.includes(term));
  const matches = new Set(group?.slugs ?? []);
  for (const category of categories) {
    const names = [
      category.name,
      category.nameRu,
      category.nameRo,
      category.nameEn,
    ]
      .filter((name): name is string => Boolean(name))
      .map(normalizeCategoryTerm);
    if (
      names.some(
        (name) =>
          name === term ||
          group?.terms.some((alias) => ` ${name} `.includes(` ${alias} `)),
      )
    )
      matches.add(category.slug);
  }
  return matches.size ? [...matches] : undefined;
}
