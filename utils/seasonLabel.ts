import type { TFunction } from "i18next";

export const seasonLabel = (
  t: TFunction,
  name: string | null | undefined,
  index: number | string | null | undefined,
): string => name || t("seerr.season_number", { season_number: index });
