import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { hashKey, type QueryKey } from "@tanstack/react-query";
import type { DownloadedItem } from "@/providers/Downloads/types";

const sortByEpisodeOrder = (a: BaseItemDto, b: BaseItemDto) =>
  (a.ParentIndexNumber ?? 0) - (b.ParentIndexNumber ?? 0) ||
  (a.IndexNumber ?? 0) - (b.IndexNumber ?? 0);

export function getDownloadedEpisodesForSeries(
  downloadedItems: DownloadedItem[] | undefined,
  seriesId: string,
): BaseItemDto[] {
  if (!downloadedItems) return [];
  return downloadedItems
    .filter((f) => f.item.SeriesId === seriesId)
    .map((f) => f.item)
    .sort(sortByEpisodeOrder);
}

export function getDownloadedEpisodesForSeason(
  downloadedItems: DownloadedItem[] | undefined,
  seriesId: string,
  seasonNumber: number,
): BaseItemDto[] {
  return getDownloadedEpisodesForSeries(downloadedItems, seriesId).filter(
    (ep) => ep.ParentIndexNumber === seasonNumber,
  );
}

export function getDownloadedEpisodesBySeasonId(
  downloadedItems: DownloadedItem[] | undefined,
  seasonId: string,
): BaseItemDto[] {
  if (!downloadedItems) return [];
  return downloadedItems
    .filter((f) => f.item.Type === "Episode" && f.item.SeasonId === seasonId)
    .map((f) => f.item)
    .sort(sortByEpisodeOrder);
}

export function getDownloadedSeasonNumbers(
  downloadedItems: DownloadedItem[] | undefined,
  seriesId: string,
): number[] {
  const episodes = getDownloadedEpisodesForSeries(downloadedItems, seriesId);
  return [
    ...new Set(
      episodes
        .map((ep) => ep.ParentIndexNumber)
        .filter((n): n is number => n != null),
    ),
  ].sort((a, b) => a - b);
}

/** Offline stand-ins for the seasons, built from the downloaded episodes. */
export function buildOfflineSeasons(
  downloadedItems: DownloadedItem[] | undefined,
  seriesId: string,
): BaseItemDto[] {
  const episodes = getDownloadedEpisodesForSeries(downloadedItems, seriesId);
  const seasonNumbers = getDownloadedSeasonNumbers(downloadedItems, seriesId);

  return seasonNumbers.map((seasonNum) => {
    const firstEpisode = episodes.find(
      (ep) => ep.ParentIndexNumber === seasonNum,
    );
    return {
      Id: `offline-season-${seasonNum}`,
      IndexNumber: seasonNum,
      // A missing name is filled in at render time (seasonLabel), so a language
      // change applies.
      Name: firstEpisode?.SeasonName,
      SeriesId: seriesId,
    } as BaseItemDto;
  });
}

export function buildOfflineSeriesFromEpisodes(
  downloadedItems: DownloadedItem[] | undefined,
  seriesId: string,
): BaseItemDto | null {
  const episodes = getDownloadedEpisodesForSeries(downloadedItems, seriesId);
  if (episodes.length === 0) return null;

  const firstEpisode = episodes[0];
  return {
    Id: seriesId,
    Name: firstEpisode.SeriesName,
    Type: "Series",
    ProductionYear: firstEpisode.ProductionYear,
    Overview: firstEpisode.SeriesName,
  } as BaseItemDto;
}

/**
 * A series query's key part that follows the downloads: offline the
 * `refreshKey` (a delete plus a finished download leaves the count unchanged),
 * online nothing, or every finished episode would blank and refetch the page.
 */
export function downloadsKeyPart(
  isOffline: boolean,
  refreshKey: number,
): number | null {
  return isOffline ? refreshKey : null;
}

/**
 * `placeholderData` for a query whose key ends with downloadsKeyPart: keeps the
 * previous answer through a download refresh (closing the player is one) so the
 * page does not blank; any other key change starts empty.
 */
export function keepThroughDownloadRefresh(queryKey: QueryKey) {
  const head = hashKey(queryKey.slice(0, -1));
  return <T>(
    previous: T | undefined,
    previousQuery?: { queryKey: QueryKey },
  ): T | undefined =>
    previousQuery && hashKey(previousQuery.queryKey.slice(0, -1)) === head
      ? previous
      : undefined;
}
