import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";

/** The player's Episodes panel lists the show on screen, so `other` needs no row of its own. */
export const inEpisodeList = (
  onScreen: BaseItemDto,
  other: BaseItemDto,
): boolean =>
  onScreen.Type === "Episode" &&
  other.Type === "Episode" &&
  Boolean(onScreen.SeriesId) &&
  onScreen.SeriesId === other.SeriesId;
