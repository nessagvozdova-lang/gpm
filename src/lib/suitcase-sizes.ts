export const SUITCASE_SIZES = ["S", "M", "L"] as const;

/** Keep legacy suitcase size names compatible with S/M/L filters. */
export function suitcaseSizeValues(size: string): string[] {
  if (["S", "Small", "Cabin"].includes(size)) return ["S", "Small", "Cabin"];
  if (["M", "Medium"].includes(size)) return ["M", "Medium"];
  if (["L", "Large"].includes(size)) return ["L", "Large"];
  return [size];
}

export function suitcaseSizeRank(size: string): number {
  const index = SUITCASE_SIZES.indexOf(
    suitcaseSizeValues(size)[0] as (typeof SUITCASE_SIZES)[number],
  );
  return index < 0 ? SUITCASE_SIZES.length : index;
}
