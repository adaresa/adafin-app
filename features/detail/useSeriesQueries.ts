import type {
  BaseItemDto,
  ItemFields,
} from "@jellyfin/sdk/lib/generated-client/models";
import { getShowApi } from "@jellyfin/sdk/lib/utils/api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { Platform } from "react-native";
import {
  buildOfflineSeriesFromEpisodes,
  downloadsKeyPart,
  getDownloadedEpisodesForSeries,
  keepThroughDownloadRefresh,
} from "@/features/downloads/offline-series";
import { useDownload } from "@/providers/DownloadProvider";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { isJellyfinItem, refetchUnlessItem } from "@/utils/jellyfin/jellyfin";
import { getUserItemData } from "@/utils/jellyfin/user-library/getUserItemData";
import { cachedListItem } from "@/utils/query/cachedListItem";

/** How often the files are asked for again while watched marks keep coming. */
const FIRST_FULL_FETCHES = 4;

const inOrder = (episodes: BaseItemDto[] | undefined): BaseItemDto[] =>
  [...(episodes || [])].sort(
    (a, b) =>
      (a.ParentIndexNumber ?? 0) - (b.ParentIndexNumber ?? 0) ||
      (a.IndexNumber ?? 0) - (b.IndexNumber ?? 0),
  );

// Offline, both are built from the downloaded episodes, read again on every download
// refresh, and keep their answer on screen while they do.
export function useSeriesQueries(seriesId: string, isOffline: boolean) {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const { getDownloadedItems, refreshKey } = useDownload();
  const queryClient = useQueryClient();

  const seriesKey = [
    "series",
    seriesId,
    isOffline,
    downloadsKeyPart(isOffline, refreshKey),
  ];
  const {
    data: item,
    isError,
    refetch,
  } = useQuery({
    queryKey: seriesKey,
    queryFn: async () => {
      if (isOffline) {
        return buildOfflineSeriesFromEpisodes(getDownloadedItems(), seriesId);
      }
      return await getUserItemData({
        api,
        userId: user?.Id,
        itemId: seriesId,
      });
    },
    // Online, the show as a list already has it: the page draws at once, and its
    // seasons and Next Up are asked for beside the show instead of after it.
    placeholderData:
      isOffline || Platform.isTV
        ? keepThroughDownloadRefresh(seriesKey)
        : () => cachedListItem(queryClient, seriesId),
    // An older cache can hold an answer that is not an item: read as none, refetched on mount.
    select: (data) => (isJellyfinItem(data) ? data : null),
    refetchOnMount: refetchUnlessItem,
    staleTime: isOffline ? Infinity : 60 * 1000,
    refetchInterval: !isOffline && Platform.isTV ? 60 * 1000 : undefined,
    enabled: isOffline || (!!api && !!user?.Id),
  });

  const fetchEpisodes = async (fields: ItemFields[]) => {
    if (!api || !user?.Id) return [];
    const res = await getShowApi(api).getEpisodes({
      seriesId,
      userId: user.Id,
      enableUserData: true,
      fields,
    });
    return res?.data.Items || [];
  };
  const episodesKey = [
    "AllEpisodes",
    seriesId,
    isOffline,
    downloadsKeyPart(isOffline, refreshKey),
  ];
  // The files and tracks of a long show's every episode take the server most of a second, so
  // the page draws from a list without them, and they follow. Neither the season's rows nor
  // Play wait for them.
  const lightKey = ["AllEpisodes", seriesId, "light"];
  const hasFull = queryClient.getQueryData(episodesKey) !== undefined;
  const light = useQuery({
    queryKey: lightKey,
    queryFn: () => fetchEpisodes(["Overview"]),
    select: inOrder,
    staleTime: 60 * 1000,
    enabled: !isOffline && !hasFull && !!api && !!user?.Id,
  });
  const {
    data: fullEpisodes,
    isLoading,
    isFetched,
    isFetching,
  } = useQuery({
    queryKey: episodesKey,
    queryFn: async () => {
      if (isOffline) {
        return getDownloadedEpisodesForSeries(getDownloadedItems(), seriesId);
      }
      const fetchFull = () =>
        fetchEpisodes([
          "MediaSources",
          "MediaStreams",
          "Overview",
          "Trickplay",
        ]);
      if (queryClient.getQueryData(episodesKey) !== undefined) {
        return fetchFull();
      }
      // An invalidation doesn't restart a query's first fetch, so a watched mark made on the
      // light list meanwhile would be drawn over by this older answer: then ask again.
      let full: BaseItemDto[] = [];
      for (let turn = 0; turn < FIRST_FULL_FETCHES; turn++) {
        const before = queryClient.getQueryState(lightKey)?.dataUpdatedAt;
        full = await fetchFull();
        const light = queryClient.getQueryState(lightKey);
        // Failed for good, it says nothing about marks.
        if (light?.status === "error") break;
        if (!light?.isInvalidated && light?.dataUpdatedAt === before) break;
      }
      return full;
    },
    placeholderData: keepThroughDownloadRefresh(episodesKey),
    select: inOrder,
    staleTime: isOffline ? Infinity : 60 * 1000,
    refetchInterval: !isOffline && Platform.isTV ? 60 * 1000 : undefined,
    enabled:
      isOffline ||
      (!!api &&
        !!user?.Id &&
        (hasFull ||
          (light.isFetched && !light.isFetching) ||
          light.failureCount > 0)),
  });
  const allEpisodes = fullEpisodes ?? (isOffline ? undefined : light.data);

  return {
    item,
    allEpisodes,
    /** The same once their files are in: a play queue carries them from episode to episode. */
    episodesWithFiles: fullEpisodes,
    /** The files are in, or could not be loaded. */
    filesSettled: fullEpisodes !== undefined || (isFetched && !isFetching),
    isLoading,
    /** The show itself could not be loaded, and nothing is cached to show. */
    failed: isError && !item,
    retry: () => void refetch(),
  };
}
