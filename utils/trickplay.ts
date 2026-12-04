import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { isAlternateVersion } from "@/utils/jellyfin/mediaSourceVersion";
import { ticksToMs } from "@/utils/time";

export interface TrickplayInfo {
  sourceId: string;
  resolution: string;
  aspectRatio: number;
  data: any;
  totalImageSheets: number;
}

/**
 * `Trickplay` is keyed by media source id, so an alternate version has its own; a
 * plugin stream with no entry of its own uses the item's.
 */
export const getTrickplayInfo = (
  item: BaseItemDto,
  mediaSourceId?: string | null,
): TrickplayInfo | null => {
  if (!item.Id || !item.Trickplay) return null;

  const sourceId =
    mediaSourceId &&
    (item.Trickplay[mediaSourceId] ||
      isAlternateVersion(item.Id, item.MediaSources, mediaSourceId))
      ? mediaSourceId
      : item.Id;
  const trickplayDataForSource = item.Trickplay[sourceId];

  if (!trickplayDataForSource) {
    return null;
  }

  const firstResolution = Object.keys(trickplayDataForSource)[0];
  if (!firstResolution) {
    return null;
  }

  const data = trickplayDataForSource[firstResolution];
  const { Interval, TileWidth, TileHeight, Width, Height, ThumbnailCount } =
    data;

  if (
    !Interval ||
    !TileWidth ||
    !TileHeight ||
    !Width ||
    !Height ||
    !item.RunTimeTicks
  ) {
    return null;
  }

  const tilesPerSheet = TileWidth * TileHeight;
  // RunTimeTicks is the primary version's; another cut can differ in length.
  const totalTiles =
    sourceId !== item.Id && ThumbnailCount
      ? ThumbnailCount
      : Math.ceil(ticksToMs(item.RunTimeTicks) / Interval);
  const totalImageSheets = Math.ceil(totalTiles / tilesPerSheet);

  return {
    sourceId,
    resolution: firstResolution,
    aspectRatio: Width / Height,
    data,
    totalImageSheets,
  };
};

export const trickplaySheetUrl = (
  api: Api,
  itemId: string,
  resolution: string,
  sheetIndex: number,
  mediaSourceId?: string | null,
) => {
  const version =
    mediaSourceId && mediaSourceId !== itemId
      ? `&MediaSourceId=${mediaSourceId}`
      : "";
  return `${api.basePath}/Videos/${itemId}/Trickplay/${resolution}/${sheetIndex}.jpg?ApiKey=${api.accessToken}${version}`;
};

export const generateTrickplayUrl = (
  item: BaseItemDto,
  sheetIndex: number,
  api: Api | null,
  mediaSourceId?: string | null,
) => {
  const info = getTrickplayInfo(item, mediaSourceId);
  if (!info || !api || !item.Id) return null;
  return trickplaySheetUrl(
    api,
    item.Id,
    info.resolution,
    sheetIndex,
    info.sourceId,
  );
};
