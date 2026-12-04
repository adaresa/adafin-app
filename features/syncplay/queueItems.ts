import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import {
  SYNCPLAY_ITEM_LOOKUP_CHUNK,
  SYNCPLAY_QUEUE_ADD_LIMIT,
} from "@/constants/SyncPlay";
import type { SyncPlayQueueItem } from "./types";

const VIDEO_TYPES = new Set(["Movie", "Episode", "Video", "MusicVideo"]);

/** Ids a group can queue from a page: its one video, or a season's or show's episodes, missing ones left out. */
export const syncPlayQueueIds = (
  items: (BaseItemDto | null | undefined)[],
): string[] =>
  items
    .filter(
      (item): item is BaseItemDto & { Id: string } =>
        !!item?.Id &&
        VIDEO_TYPES.has(item.Type ?? "") &&
        item.LocationType !== "Virtual",
    )
    .slice(0, SYNCPLAY_QUEUE_ADD_LIMIT)
    .map((item) => item.Id);

/** The queue's videos as one key: each id once, order-free, so a reorder or a repeat needs no new lookup. */
export const syncPlayLookupKey = (playlist: SyncPlayQueueItem[]): string =>
  [...new Set(playlist.map((entry) => entry.ItemId))].sort().join(",");

/** The ids of one lookup, split so that no request outgrows its query string. */
export const syncPlayLookupChunks = (ids: string[]): string[][] => {
  const unique = [...new Set(ids)];
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += SYNCPLAY_ITEM_LOOKUP_CHUNK)
    chunks.push(unique.slice(i, i + SYNCPLAY_ITEM_LOOKUP_CHUNK));
  return chunks;
};
