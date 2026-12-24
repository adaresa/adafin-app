import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { TFunction } from "i18next";

/** "Episode N" in the app's language, nothing for an episode without a number. */
export const episodeNumberLabel = (
  t: TFunction,
  index: number | null | undefined,
): string =>
  index === null || index === undefined
    ? ""
    : t("item_card.episode_number", { episode_number: index });

/**
 * "S1:E2" with the caller's separator. An episode without a season number, as in Jellyfin's
 * "Season Unknown", is "E2"; one without a number of its own has no code.
 */
export const episodeCode = (
  {
    ParentIndexNumber: season,
    IndexNumber: number,
  }: Pick<BaseItemDto, "ParentIndexNumber" | "IndexNumber">,
  separator = "",
): string => {
  if (number == null) return "";
  return season == null ? `E${number}` : `S${season}${separator}E${number}`;
};
