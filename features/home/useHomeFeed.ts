// Every request runs at once and is persisted, so a launch draws the last Home
// at once. The server's feeds are used when offered; on failure the device merges.
import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import {
  getLibraryApi,
  getShowApi,
  getUserViewApi,
} from "@jellyfin/sdk/lib/utils/api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useMemo, useState } from "react";
import {
  HOME_FEED_TIMEOUT_MS,
  HOME_NEXT_UP_CUTOFF_DAYS,
  HOME_RECENT_FETCH_LIMIT,
  HOME_RECENTLY_PLAYED_LIMIT,
  HOME_STALE_MS,
  HOME_VIDEO_FETCH_LIMIT,
} from "@/constants/Home";
import { manhwaQueryKeys } from "@/features/manhwa/api/queryKeys";
import {
  manhwaRetryDelay,
  retryManhwaQuery,
  useManhwaContext,
} from "@/features/manhwa/library/queries";
import { useNewestPlace } from "@/features/manhwa/progress/places";
import { manhwaTabVisibleAtom } from "@/features/manhwa/session/state";
import { useRemapHiddenLibraries } from "@/hooks/useRemapHiddenLibraries";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { useSettings } from "@/utils/atoms/settings";
import { currentCapabilitiesAtom } from "@/utils/capabilities/atoms";
import type { HomeFeature } from "@/utils/capabilities/parse";
import { applyHides } from "./continueHides";
import {
  buildClientFeed,
  type HomeEntry,
  type HomeFeed,
  type ManhwaSources,
  mergeRecentlyAdded,
  pickHero,
  type VideoSources,
} from "./feed";
import {
  excludeLibrariesParam,
  fetchServerFeed,
  serverFeedRoutes,
} from "./serverFeed";
import { useContinueHides } from "./useContinueHides";

const IMAGE_TYPES = ["Primary", "Backdrop", "Thumb"] as const;
const DAY_MS = 24 * 60 * 60 * 1000;

// The `home` family is persisted (PERSISTED_QUERY_FAMILIES) and invalidated
// after playback and on focus.
export const homeQueryKey = (
  part: string,
  server: string | undefined,
  userId: string | undefined,
  ...rest: string[]
) => ["home", "adafin", part, server ?? "", userId ?? "", ...rest] as const;

const viewsKey = (userId: string | undefined) => ["home", "userViews", userId];

// Watch shares this query.
export const userViewsQuery = (
  api: Api | null | undefined,
  userId: string | undefined,
) => ({
  queryKey: viewsKey(userId),
  staleTime: 60_000,
  queryFn: async () =>
    (await getUserViewApi(api!).getUserViews({ userId })).data.Items ?? null,
});

// Watch's Up next uses the same key and request, so the tabs share it.
export const fetchResume = async (
  api: Api,
  userId: string | undefined,
): Promise<BaseItemDto[]> =>
  (
    await getLibraryApi(api).getResumeItems({
      userId,
      includeItemTypes: ["Movie", "Episode"],
      limit: HOME_VIDEO_FETCH_LIMIT,
      fields: ["DateCreated", "PrimaryImageAspectRatio"],
      imageTypeLimit: 1,
      enableImageTypes: [...IMAGE_TYPES],
      enableUserData: true,
    })
  ).data.Items ?? [];

export const fetchNextUp = async (
  api: Api,
  userId: string | undefined,
): Promise<BaseItemDto[]> =>
  (
    await getShowApi(api).getNextUp({
      userId,
      limit: HOME_VIDEO_FETCH_LIMIT,
      fields: ["DateCreated", "PrimaryImageAspectRatio"],
      imageTypeLimit: 1,
      enableImageTypes: [...IMAGE_TYPES],
      enableResumable: false,
      enableRewatching: false,
      nextUpDateCutoff: new Date(
        Date.now() - HOME_NEXT_UP_CUTOFF_DAYS * DAY_MS,
      ).toISOString(),
    })
  ).data.Items ?? [];

export const fetchRecentlyPlayed = async (
  api: Api,
  userId: string | undefined,
): Promise<BaseItemDto[]> =>
  (
    await getLibraryApi(api).getItems({
      userId,
      recursive: true,
      includeItemTypes: ["Episode"],
      isPlayed: true,
      sortBy: ["DatePlayed"],
      sortOrder: ["Descending"],
      limit: HOME_RECENTLY_PLAYED_LIMIT,
      enableImages: false,
      enableUserData: true,
      enableTotalRecordCount: false,
    })
  ).data.Items ?? [];

const EXCLUDED_COLLECTIONS = new Set([
  "playlists",
  "livetv",
  "boxsets",
  "channels",
  "folders",
  "music",
  "books",
  "photos",
]);

// Undefined: one request across every library.
const latestParents = (
  views: readonly BaseItemDto[] | undefined,
  hidden: readonly string[],
  excludes: readonly string[],
): string[] | undefined => {
  if (hidden.length === 0 && excludes.length === 0) return undefined;
  const skip = new Set([...hidden, ...excludes]);
  return (views ?? [])
    .filter(
      (view) =>
        view.Id &&
        !skip.has(view.Id) &&
        !EXCLUDED_COLLECTIONS.has(view.CollectionType ?? ""),
    )
    .map((view) => view.Id as string);
};

// Not /Items/Latest: asked without a library, it answers with two series from
// one library on a server with several.
const fetchRecent = async (
  api: Api,
  userId: string,
  parents: string[] | undefined,
): Promise<BaseItemDto[]> => {
  const ask = async (parentId?: string) =>
    (
      await getLibraryApi(api).getItems({
        userId,
        parentId,
        recursive: true,
        includeItemTypes: ["Movie", "Episode"],
        sortBy: ["DateCreated"],
        sortOrder: ["Descending"],
        limit: HOME_RECENT_FETCH_LIMIT,
        fields: ["DateCreated", "PrimaryImageAspectRatio"],
        imageTypeLimit: 1,
        enableImageTypes: [...IMAGE_TYPES],
        enableUserData: true,
        enableTotalRecordCount: false,
      })
    ).data.Items ?? [];
  if (!parents) return ask();
  const lists = await Promise.all(parents.map((parentId) => ask(parentId)));
  return lists
    .flat()
    .sort(
      (a, b) =>
        (Date.parse(b.DateCreated ?? "") || 0) -
        (Date.parse(a.DateCreated ?? "") || 0),
    );
};

// Servers whose feed failed or was slow this session.
const serverFeedFallback = new Set<string>();

const withTimeout = async <T>(
  run: (signal: AbortSignal) => Promise<T>,
  outer: AbortSignal | undefined,
): Promise<T> => {
  const controller = new AbortController();
  const abort = () => controller.abort();
  outer?.addEventListener("abort", abort);
  const timer = setTimeout(abort, HOME_FEED_TIMEOUT_MS);
  try {
    return await run(controller.signal);
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener("abort", abort);
  }
};

export interface HomeFeedState {
  feed: HomeFeed;
  loading: boolean;
  /** Every request failed and nothing is cached. */
  error: boolean;
  source: "device" | "server";
  favoriteSeriesIds: ReadonlySet<string>;
  refetch: () => Promise<void>;
}

export const useHomeFeed = (): HomeFeedState => {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const userId = user?.Id ?? undefined;
  const server = api?.basePath;
  const queryClient = useQueryClient();
  const { settings } = useSettings();
  const ready = Boolean(api && userId);

  const homeFeature: HomeFeature | undefined = useAtomValue(
    currentCapabilitiesAtom,
  )?.home;
  const manhwa = useManhwaContext();
  const manhwaVisible = useAtomValue(manhwaTabVisibleAtom);
  const [fellBack, setFellBack] = useState(() =>
    server ? serverFeedFallback.has(server) : false,
  );
  const routes = serverFeedRoutes(homeFeature, server, fellBack);
  const useServer = Boolean(routes && ready);
  const hidden = settings.hiddenLibraries ?? [];
  const excludeLibraries = excludeLibrariesParam(hidden);

  const serverFeed = useQuery({
    queryKey: homeQueryKey(
      "serverFeed",
      server,
      userId,
      excludeLibraries ?? "",
    ),
    enabled: useServer,
    staleTime: HOME_STALE_MS,
    retry: false,
    queryFn: async ({ signal }) => {
      try {
        return await withTimeout(
          (timeoutSignal) =>
            fetchServerFeed(api!, routes!, excludeLibraries, timeoutSignal),
          signal,
        );
      } catch (error) {
        if (!signal.aborted && server) {
          serverFeedFallback.add(server);
          setFellBack(true);
        }
        throw error;
      }
    },
  });
  const deviceMerges = !useServer || serverFeed.isError;

  const video = (part: string) => ({
    queryKey: homeQueryKey(part, server, userId),
    enabled: ready && deviceMerges,
    staleTime: HOME_STALE_MS,
  });

  const resume = useQuery({
    ...video("resume"),
    queryFn: () => fetchResume(api!, userId),
  });

  const nextUp = useQuery({
    ...video("nextUp"),
    queryFn: () => fetchNextUp(api!, userId),
  });

  const recentlyPlayed = useQuery({
    ...video("recentlyPlayed"),
    queryFn: () => fetchRecentlyPlayed(api!, userId),
  });

  // Fetched whatever the source: the server's feeds don't say which are favourites.
  const favoriteSeries = useQuery({
    ...video("favoriteSeries"),
    enabled: ready,
    queryFn: async () =>
      (
        await getLibraryApi(api!).getItems({
          userId,
          recursive: true,
          includeItemTypes: ["Series"],
          isFavorite: true,
          enableImages: false,
          enableUserData: false,
          enableTotalRecordCount: false,
        })
      ).data.Items?.map((item) => item.Id ?? "").filter(Boolean) ?? [],
  });

  const views = useQuery({
    ...userViewsQuery(api, userId),
    enabled: ready,
  });
  // Keeps the hidden views hidden across Jellyfin 12's id change.
  useRemapHiddenLibraries(views.data, userId);
  const parents = latestParents(
    views.data ?? undefined,
    hidden,
    user?.Configuration?.LatestItemsExcludes ?? [],
  );
  const latest = useQuery({
    queryKey: homeQueryKey(
      "recent",
      server,
      userId,
      parents ? parents.join(",") : "all",
    ),
    enabled: ready && (parents === undefined || views.isSuccess),
    staleTime: HOME_STALE_MS,
    queryFn: () => fetchRecent(api!, userId!, parents),
  });
  const latestEpisodes = useMemo(
    () =>
      (latest.data ?? []).filter(
        (item) => item.Type === "Episode" && !item.UserData?.Played,
      ),
    [latest.data],
  );

  const manhwaLibrary = useQuery({
    queryKey: homeQueryKey("manhwa", manhwa.server, manhwa.userId),
    enabled: manhwa.ready && deviceMerges,
    staleTime: HOME_STALE_MS,
    retry: retryManhwaQuery,
    retryDelay: manhwaRetryDelay,
    queryFn: async ({ signal }) => {
      const series = await manhwa.source!.fetchLibrary(manhwa.session!, signal);
      // Read opens at once on what Home just read.
      queryClient.setQueryData(
        manhwaQueryKeys.library(manhwa.server, manhwa.userId),
        series,
      );
      return series;
    },
  });

  // "New" is measured from when the answers came, not from each render.
  const now = Math.max(
    resume.dataUpdatedAt,
    nextUp.dataUpdatedAt,
    latest.dataUpdatedAt,
    manhwaLibrary.dataUpdatedAt,
  );
  // Where the reader last was, when the bridge's library still lags.
  const newestPlace = useNewestPlace({
    server: manhwa.server,
    userId: manhwa.userId,
  });
  const libraryData = manhwaLibrary.data;
  const manhwaData = useMemo(
    () => libraryData?.map(newestPlace),
    [libraryData, newestPlace],
  );
  const manhwaSources = useMemo<ManhwaSources | undefined>(
    () => (manhwaVisible && manhwaData ? { series: manhwaData } : undefined),
    [manhwaVisible, manhwaData],
  );
  const favorites = favoriteSeries.data;
  const favoriteSeriesIds = useMemo(
    () => new Set<string>(favorites ?? []),
    [favorites],
  );

  const feed = useMemo<HomeFeed>(() => {
    if (!deviceMerges && serverFeed.data) {
      const { continue: continueRow, newForYou } = serverFeed.data;
      // Without manhwa for this profile, the server's chapters stay out too.
      const allowed = (entry: { source: string }) =>
        manhwaVisible || entry.source !== "manhwa";
      const placed = (entry: HomeEntry): HomeEntry =>
        entry.source === "manhwa"
          ? { ...entry, series: newestPlace(entry.series) }
          : entry;
      const shownNew = newForYou.filter(allowed).map(placed);
      const shownContinue = continueRow.filter(allowed).map(placed);
      return {
        hero: pickHero(shownNew, shownContinue),
        continue: shownContinue,
        newForYou: shownNew,
        recentlyAdded: mergeRecentlyAdded(
          latest.data ?? [],
          new Set(shownNew.map((entry) => entry.titleKey)),
        ),
      };
    }
    const sources: VideoSources = {
      resume: resume.data ?? [],
      nextUp: nextUp.data ?? [],
      recentlyPlayed: recentlyPlayed.data ?? [],
      latestEpisodes,
      latest: latest.data ?? [],
      favoriteSeriesIds,
    };
    return buildClientFeed(sources, manhwaSources, now);
  }, [
    deviceMerges,
    serverFeed.data,
    manhwaVisible,
    newestPlace,
    latest.data,
    resume.data,
    nextUp.data,
    recentlyPlayed.data,
    latestEpisodes,
    favoriteSeriesIds,
    manhwaSources,
    now,
  ]);

  const { hides } = useContinueHides();
  const shown = useMemo<HomeFeed>(() => {
    if (hides.length === 0) return feed;
    const continueRow = applyHides(feed.continue, hides);
    return {
      ...feed,
      continue: continueRow,
      hero: pickHero(feed.newForYou, continueRow),
    };
  }, [feed, hides]);

  // Skeletons until these answer, so the first rows don't reorder under the thumb.
  const core = deviceMerges ? [resume, nextUp, recentlyPlayed] : [serverFeed];
  const loading =
    !ready ||
    core.some((query) => query.isPending && query.fetchStatus !== "idle");
  const empty =
    feed.continue.length === 0 &&
    feed.newForYou.length === 0 &&
    feed.recentlyAdded.length === 0;
  const error =
    ready &&
    empty &&
    [...core, latest].every(
      (query) => query.isError && query.data === undefined,
    );

  // A disabled query's refetch still runs its function: only the ones in use.
  const refetch = async () => {
    const inUse = [
      [serverFeed, useServer],
      [resume, deviceMerges],
      [nextUp, deviceMerges],
      [recentlyPlayed, deviceMerges],
      [favoriteSeries, ready],
      [latest, ready],
      [manhwaLibrary, manhwa.ready && deviceMerges],
    ] as const;
    await Promise.all(
      inUse
        .filter(([, used]) => used && ready)
        .map(([query]) => query.refetch()),
    );
  };

  return {
    feed: shown,
    loading,
    error,
    source: deviceMerges ? "device" : "server",
    favoriteSeriesIds,
    refetch,
  };
};
