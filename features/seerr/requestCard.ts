import { type DownloadingItem, type MediaRequest, MediaType } from "./types";

export const downloadProgress = (item: DownloadingItem): number =>
  item.size ? Math.round(((item.size - item.sizeLeft) / item.size) * 100) : 0;

// For a series, only the seasons it asked for.
export const requestDownloads = (request: MediaRequest): DownloadingItem[] => {
  const items =
    (request.is4k
      ? request.media?.downloadStatus4k
      : request.media?.downloadStatus) ?? [];
  const seasons =
    request.type === MediaType.TV
      ? (request.seasons ?? []).map((season) => season.seasonNumber)
      : [];
  if (seasons.length === 0) return items;
  return items.filter(
    (item) => item.episode && seasons.includes(item.episode.seasonNumber),
  );
};
