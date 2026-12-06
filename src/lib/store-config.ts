/** All current catalog and checkout amounts are integer Moldovan bani. */
export const STORE_CURRENCY = "MDL" as const;
export const DELIVERY_COUNTRY = "MD";
export const DELIVERY_OPTIONS = {
  standard: {
    title: "Standard delivery",
    timing: "Within 3 days across Moldova",
    fee: 10000,
    freeFrom: 80000,
  },
  express: {
    title: "Express delivery",
    timing: "Same-day delivery in Chișinău",
    fee: 10000,
    freeFrom: 200000,
  },
} as const;

export function isExpressCity(city: string) {
  const name = city
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim()
    .replace(/^(?:(?:mun(?:icipiul)?|г(?:ород)?|city)\.?\s+)/u, "");
  return /^(?:chisinau|kishinev|kisinev|кишинев)$/u.test(name);
}
/** Used only to import the original development catalog, not for checkout. */
export const LEGACY_CATALOG_RATE = 19.4;
export const FIRST_PURCHASE_CODE = "GPM21";
