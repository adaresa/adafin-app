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

  const episodesKey = [
    "AllEpisodes",
    seriesId,
    isOffline,
    downloadsKeyPart(isOffline, refreshKey),
  ];
  const { data: allEpisodes, isLoading } = useQuery({
    queryKey: episodesKey,
    queryFn: async () => {
      if (isOffline) {
        return getDownloadedEpisodesForSeries(getDownloadedItems(), seriesId);
      }
      if (!api || !user?.Id) return [];

      const res = await getShowApi(api).getEpisodes({
        seriesId: seriesId,
        userId: user.Id,
        enableUserData: true,
        fields: ["MediaSources", "MediaStreams", "Overview", "Trickplay"],
      });
      return res?.data.Items || [];
    },
    placeholderData: keepThroughDownloadRefresh(episodesKey),
    select: (data) =>
      [...(data || [])].sort(
        (a, b) =>
          (a.ParentIndexNumber ?? 0) - (b.ParentIndexNumber ?? 0) ||
          (a.IndexNumber ?? 0) - (b.IndexNumber ?? 0),
      ),
    staleTime: isOffline ? Infinity : 60 * 1000,
    refetchInterval: !isOffline && Platform.isTV ? 60 * 1000 : undefined,
    enabled: isOffline || (!!api && !!user?.Id),
  });

  return {
    item,
    allEpisodes,
    isLoading,
    /** The show itself could not be loaded, and nothing is cached to show. */
    failed: isError && !item,
    retry: () => void refetch(),
  };
}
