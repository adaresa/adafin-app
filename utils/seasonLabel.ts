import type { TFunction } from "i18next";

export const seasonLabel = (
  t: TFunction,
  name: string | null | undefined,
  index: number | string | null | undefined,
): string => name || t("seerr.season_number", { season_number: index });

/** Null while the seasons are unknown, rather than a "Season 1" the series may lack. */
export const seasonHeading = (
  t: TFunction,
  seasons: { Name?: string | null; IndexNumber?: number | null }[] | undefined,
  index: number | string,
): string | null => {
  if (seasons === undefined) return null;
  const season = seasons.find(
    (s) => s.IndexNumber === index || s.Name === String(index),
  );
  return seasonLabel(t, season?.Name, index);
};
