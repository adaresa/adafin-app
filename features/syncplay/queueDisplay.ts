import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import type { TFunction } from "i18next";
import { SYNCPLAY_QUEUE_POSTER_WIDTH } from "@/constants/SyncPlay";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";

/** The queue's videos by media id: absent while being looked up, null when the library has none. */
export type SyncPlayQueueItems = Record<string, BaseItemDto | null>;

export const syncPlayQueueTitle = (
  t: TFunction,
  item: BaseItemDto | null | undefined,
): string =>
  item === undefined
    ? t("common.loading")
    : item?.Name || t("syncplay.unavailable_video");

const episodeNumber = (item: BaseItemDto) =>
  item.ParentIndexNumber != null && item.IndexNumber != null
    ? `S${item.ParentIndexNumber}:E${item.IndexNumber}`
    : null;

/** Under a queue row's title: the series for an episode, the year for a film. */
export const syncPlayQueueSubtitle = (item: BaseItemDto): string =>
  item.Type === "Episode"
    ? [item.SeriesName, episodeNumber(item)].filter(Boolean).join(" · ")
    : item.ProductionYear
      ? String(item.ProductionYear)
      : "";

/** A queue row's poster. An episode's own image is a wide still, so it shows its series. */
export const syncPlayQueuePosterUrl = (
  api: Api | null | undefined,
  item: BaseItemDto | null | undefined,
): string | null =>
  getItemImageUrl(api, item, "poster", {
    width: SYNCPLAY_QUEUE_POSTER_WIDTH,
  });
