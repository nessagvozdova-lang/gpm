import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { localeTag } from "./localization";
import { STORE_CURRENCY } from "./store-config";
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
export function money(
  cents: number,
  currency = STORE_CURRENCY as string,
  locale = "en",
) {
  return new Intl.NumberFormat(localeTag(locale), {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}
