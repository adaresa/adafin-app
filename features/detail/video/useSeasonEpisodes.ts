import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getShowApi } from "@jellyfin/sdk/lib/utils/api";
import { useQuery } from "@tanstack/react-query";
import { useAtom, useAtomValue } from "jotai";
import { useCallback, useEffect, useMemo } from "react";
import { episodeRowState } from "@/features/detail/episodeRowState";
import { seasonIndexAtom } from "@/features/detail/SeasonPicker";
import {
  buildOfflineSeasons,
  downloadsKeyPart,
  getDownloadedEpisodesForSeason,
  keepThroughDownloadRefresh,
} from "@/features/downloads/offline-series";
import { useDownload } from "@/providers/DownloadProvider";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import {
  findRememberedSeason,
  replacementSeason,
} from "@/utils/seasonSelection";
import { pickInitialSeason, rememberedValue, sortSeasons } from "./seasons";

// SeasonPicker's queries, under its keys, so either page fills the other's cache.
// `wantedSeason` opens when none is remembered; `ready` is false until it is known,
// so the page does not settle on season 1 first. `allEpisodes`, the show's own list,
// fills a season until its own answer, which adds the specials shown within it.
export function useSeasonEpisodes(
  series: BaseItemDto,
  {
    isOffline,
    wantedSeason,
    ready,
    allEpisodes,
  }: {
    isOffline: boolean;
    wantedSeason?: number;
    ready: boolean;
    allEpisodes?: BaseItemDto[];
  },
) {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const [remembered, setRemembered] = useAtom(seasonIndexAtom);
  const { getDownloadedItems, refreshKey } = useDownload();
  const seriesId = series.Id ?? "";
  const seasonIndex = remembered[seriesId];

  const seasonsKey = [
    "seasons",
    series.Id,
    isOffline,
    downloadsKeyPart(isOffline, refreshKey),
  ];
  const seasonsQuery = useQuery({
    queryKey: seasonsKey,
    placeholderData: keepThroughDownloadRefresh(seasonsKey),
    queryFn: async () => {
      if (isOffline) return buildOfflineSeasons(getDownloadedItems(), seriesId);
      if (!api || !user?.Id || !series.Id) return [];
      const response = await getShowApi(api).getSeasons({
        seriesId: series.Id,
        userId: user.Id,
        fields: [
          "ItemCounts",
          "PrimaryImageAspectRatio",
          "CanDelete",
          "MediaSourceCount",
        ],
      });
      return response.data.Items || [];
    },
    staleTime: isOffline ? Infinity : 60,
    enabled: isOffline || (!!api && !!user?.Id && !!series.Id),
  });
  const seasons = useMemo(
    () => sortSeasons(seasonsQuery.data ?? []),
    [seasonsQuery.data],
  );

  const select = useCallback(
    (season: BaseItemDto) => {
      const value = rememberedValue(season);
      if (!seriesId || value === undefined) return;
      setRemembered((prev) =>
        prev[seriesId] === value ? prev : { ...prev, [seriesId]: value },
      );
    },
    [seriesId, setRemembered],
  );

  // No season remembered for this show: open on the wanted one, once known.
  useEffect(() => {
    if (!ready || seasonIndex !== undefined) return;
    const initial = pickInitialSeason(seasons, wantedSeason);
    if (initial) select(initial);
  }, [ready, seasonIndex, seasons, wantedSeason, select]);

  // Offline, deleting a season's last episode takes the season away.
  useEffect(() => {
    const replacement = replacementSeason(seasons, seasonIndex);
    if (replacement === undefined || !seriesId) return;
    setRemembered((prev) => ({ ...prev, [seriesId]: replacement }));
  }, [seriesId, seasons, seasonIndex, setRemembered]);

  const season = findRememberedSeason(seasons, seasonIndex);
  const seasonId = season?.Id ?? null;
  const seasonNumber = isOffline ? (season?.IndexNumber ?? null) : null;

  const episodesKey = [
    "episodes",
    series.Id,
    isOffline ? seasonNumber : seasonId,
    isOffline,
    downloadsKeyPart(isOffline, refreshKey),
  ];
  const fromShow = useMemo(() => {
    if (isOffline || !seasonId) return undefined;
    const own = allEpisodes?.filter((e) => e.SeasonId === seasonId);
    return own?.length ? own : undefined;
  }, [isOffline, seasonId, allEpisodes]);
  const episodesQuery = useQuery({
    queryKey: episodesKey,
    placeholderData: isOffline
      ? keepThroughDownloadRefresh(episodesKey)
      : fromShow,
    queryFn: async () => {
      if (isOffline) {
        return getDownloadedEpisodesForSeason(
          getDownloadedItems(),
          seriesId,
          seasonNumber!,
        );
      }
      if (!api || !user?.Id || !series.Id || !seasonId) return [];
      const res = await getShowApi(api).getEpisodes({
        seriesId: series.Id,
        userId: user.Id,
        seasonId,
        enableUserData: true,
        fields: ["MediaSources", "MediaStreams", "Overview", "Trickplay"],
      });
      return res.data.Items ?? [];
    },
    staleTime: isOffline ? Infinity : 0,
    enabled: isOffline
      ? !!series.Id && seasonNumber !== null
      : !!api && !!user?.Id && !!series.Id && !!seasonId,
  });

  const awaitingSeason = seasons.length > 0 && !season;
  const state = episodeRowState(seasonsQuery, episodesQuery, awaitingSeason);

  return {
    seasons,
    season,
    select,
    episodes: episodesQuery.data,
    state,
    refetch: () => {
      void seasonsQuery.refetch();
      void episodesQuery.refetch();
    },
  };
}
