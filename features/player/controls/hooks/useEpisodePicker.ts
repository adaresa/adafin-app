import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getShowApi } from "@jellyfin/sdk/lib/utils/api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { atom, useAtom } from "jotai";
import { useCallback, useEffect, useMemo } from "react";
import type { SeasonIndexState } from "@/features/detail/SeasonDropdown";
import {
  getDownloadedEpisodesForSeason,
  getDownloadedSeasonNumbers,
} from "@/features/downloads/offline-series";
import { useDownload } from "@/providers/DownloadProvider";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { useOfflineMode } from "@/providers/OfflineModeProvider";
import { getUserItemData } from "@/utils/jellyfin/user-library/getUserItemData";

export const seasonIndexAtom = atom<SeasonIndexState>({});

/** The seasons of the show that is playing, and the episodes of the one picked. */
export const useEpisodePicker = (item: BaseItemDto) => {
  const [api] = useAtom(apiAtom);
  const [user] = useAtom(userAtom);
  const [seasonIndexState, setSeasonIndexState] = useAtom(seasonIndexAtom);
  const isOffline = useOfflineMode();

  const pickSeason = useCallback(
    (index: number | null | undefined) =>
      setSeasonIndexState((prev) => ({
        ...prev,
        [item.ParentId ?? ""]: index,
      })),
    [item.ParentId, setSeasonIndexState],
  );

  // Opens on the season that is playing, whatever was looked at last time.
  useEffect(() => {
    if (item.SeriesId) pickSeason(item.ParentIndexNumber ?? 0);
  }, []);

  // The live downloads DB, not the provider's snapshot, which lags the
  // ["episodes"]/["seasons"] invalidation after a progress write.
  const { getDownloadedItems } = useDownload();

  const seasonIndex = seasonIndexState[item.ParentId ?? ""];

  const { data: seasons, isError: seasonsFailed } = useQuery({
    queryKey: ["seasons", item.SeriesId],
    queryFn: async (): Promise<BaseItemDto[] | undefined> => {
      if (isOffline) {
        if (!item.SeriesId) return [];
        const seasonNumbers = getDownloadedSeasonNumbers(
          getDownloadedItems(),
          item.SeriesId,
        );
        // Unnamed: `seasonLabel` names them in the app's language.
        return seasonNumbers.map((seasonNumber) => ({
          Id: seasonNumber?.toString(),
          IndexNumber: seasonNumber,
          SeriesId: item.SeriesId,
        }));
      }

      if (!api || !user?.Id || !item.SeriesId) return [];
      const response = await getShowApi(api).getSeasons({
        seriesId: item.SeriesId,
        userId: user.Id,
        fields: [
          "ItemCounts",
          "PrimaryImageAspectRatio",
          "CanDelete",
          "MediaSourceCount",
        ],
      });
      return response.data.Items;
    },
    enabled: isOffline
      ? !!item.SeriesId
      : !!api && !!user?.Id && !!item.SeasonId,
  });

  const seasonsInOrder = useMemo(
    () =>
      [...(seasons ?? [])].sort(
        (a, b) => Number(a.IndexNumber) - Number(b.IndexNumber),
      ),
    [seasons],
  );

  const selectedSeasonId: string | null = useMemo(
    () =>
      seasons
        ?.find((season) => season.IndexNumber === seasonIndex)
        ?.Id?.toString() || null,
    [seasons, seasonIndex],
  );

  // An episode without a season number: the first season rather than nothing.
  useEffect(() => {
    if (seasonsInOrder.length > 0 && !selectedSeasonId) {
      pickSeason(seasonsInOrder[0].IndexNumber);
    }
  }, [seasonsInOrder, selectedSeasonId, pickSeason]);

  const {
    data: episodes,
    isLoading: episodesLoading,
    isError: episodesFailed,
  } = useQuery({
    queryKey: ["episodes", item.SeriesId, selectedSeasonId],
    queryFn: async () => {
      if (isOffline) {
        if (!item.SeriesId || typeof seasonIndex !== "number") return [];
        return getDownloadedEpisodesForSeason(
          getDownloadedItems(),
          item.SeriesId,
          seasonIndex,
        );
      }
      if (!api || !user?.Id || !item.Id || !selectedSeasonId) return [];
      const res = await getShowApi(api).getEpisodes({
        seriesId: item.SeriesId || "",
        userId: user.Id,
        seasonId: selectedSeasonId || undefined,
        enableUserData: true,
        fields: ["MediaSources", "MediaStreams", "Overview"],
      });

      return res.data.Items;
    },
    enabled: !!api && !!user?.Id && !!selectedSeasonId,
  });

  const queryClient = useQueryClient();
  useEffect(() => {
    if (isOffline) return;

    for (const e of episodes || []) {
      queryClient.prefetchQuery({
        queryKey: ["item", e.Id],
        queryFn: async () => {
          if (!e.Id) return;
          const res = await getUserItemData({
            api,
            userId: user?.Id,
            itemId: e.Id,
          });
          return res;
        },
        staleTime: 60 * 5 * 1000,
      });
    }
  }, [episodes, isOffline]);

  return {
    seasons: seasonsInOrder,
    seasonIndex,
    pickSeason,
    seasonId: selectedSeasonId,
    episodes,
    isLoading: !episodes || episodesLoading,
    failed: !episodes && (seasonsFailed || episodesFailed),
  };
};
