import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getShowApi } from "@jellyfin/sdk/lib/utils/api";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { getDownloadedEpisodesBySeasonId } from "@/features/downloads/offline-series";
import { useDownload } from "@/providers/DownloadProvider";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { useOfflineMode } from "@/providers/OfflineModeProvider";
import { queryResultItems } from "@/utils/jellyfin/queryResult";

/** The episodes of the season an episode is in, itself included. */
export function useSiblingEpisodes(item: BaseItemDto | null | undefined) {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const isOffline = useOfflineMode();
  // The live (cached) downloads DB, not the provider's snapshot, so a refetch after
  // updateDownloadedItem() sees the latest state.
  const { getDownloadedItems } = useDownload();

  const seasonId = item?.SeasonId;

  return useQuery({
    queryKey: ["episodes", seasonId, isOffline],
    queryFn: async () => {
      if (isOffline) {
        return getDownloadedEpisodesBySeasonId(getDownloadedItems(), seasonId!);
      }
      if (!api || !user?.Id || !item?.SeriesId) return [];
      const response = await getShowApi(api).getEpisodes({
        userId: user.Id,
        seasonId: seasonId || undefined,
        seriesId: item.SeriesId,
        enableUserData: true,
        fields: [
          "ItemCounts",
          "PrimaryImageAspectRatio",
          "CanDelete",
          "MediaSourceCount",
          "Overview",
        ],
      });
      // An answer without the list (a proxy's page, an empty body) fails the
      // query rather than emptying it: a refetch keeps the episodes shown.
      return queryResultItems(response);
    },
    enabled: !!seasonId && (isOffline || (!!api && !!user?.Id)),
  });
}
