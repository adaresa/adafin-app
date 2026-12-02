/**
 * Home's data (design brief §7): every request at once, never one waiting on
 * another, each cached on its own and kept on disk (the `home` query family is
 * persisted and refreshed after playback), so a launch draws the last Home at
 * once and refreshes it in place.
 *
 * The rows come from the server's feeds when the capability document offers
 * them (S1), and from the device's merge otherwise or when they fail. Plain
 * Jellyfin, with no Adafin server, is the device's merge with no manhwa.
 */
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
import { currentCapabilitiesAtom } from "@/adafin/capabilities/atoms";
import type { HomeFeature } from "@/adafin/capabilities/parse";
import {
  HOME_FEED_TIMEOUT_MS,
  HOME_NEXT_UP_CUTOFF_DAYS,
  HOME_RECENT_FETCH_LIMIT,
  HOME_RECENTLY_PLAYED_LIMIT,
  HOME_STALE_MS,
  HOME_VIDEO_FETCH_LIMIT,
} from "@/adafin/constants";
import { parseLibrary } from "@/adafin/manhwa/api/library";
import { manhwaQueryKeys } from "@/adafin/manhwa/api/queryKeys";
import {
  manhwaRetryDelay,
  retryManhwaQuery,
  useManhwaContext,
} from "@/adafin/manhwa/library/queries";
import { useNewestPlace } from "@/adafin/manhwa/progress/places";
import { manhwaTabVisibleAtom } from "@/adafin/manhwa/session/state";
import { useRemapHiddenLibraries } from "@/hooks/useRemapHiddenLibraries";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { useSettings } from "@/utils/atoms/settings";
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
import { parseServerFeed } from "./serverFeed";
import { useContinueHides } from "./useContinueHides";

const IMAGE_TYPES = ["Primary", "Backdrop", "Thumb"] as const;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Every Home query starts with upstream's `home` family: persisted to disk
 * (`PERSISTED_QUERY_FAMILIES`) and invalidated after playback and on focus
 * with upstream's own Home keys (`PLAYBACK_PROGRESS_QUERY_KEYS`,
 * `useRefreshLibraryOnFocus`).
 */
export const homeQueryKey = (
  part: string,
  server: string | undefined,
  userId: string | undefined,
  ...rest: string[]
) => ["home", "adafin", part, server ?? "", userId ?? "", ...rest] as const;

/** Upstream's views query, shared with its Home and Watch. */
const viewsKey = (userId: string | undefined) => ["home", "userViews", userId];

/** The user's libraries, as upstream's Home asked them; Watch shares it. */
export const userViewsQuery = (
  api: Api | null | undefined,
  userId: string | undefined,
) => ({
  queryKey: viewsKey(userId),
  staleTime: 60_000,
  queryFn: async () =>
    (await getUserViewApi(api!).getUserViews({ userId })).data.Items ?? null,
});

/**
 * Movies and episodes in progress. Watch's Up next reads the same answer
 * (same key and request), so the two tabs share one request.
 */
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

/** The next unstarted episode of each show being watched. */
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

/** Played episodes, newest first: each show's last activity. */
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

/** Library types whose latest items Home can show as cards. */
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

/**
 * Which libraries the recently added request asks: undefined for one request
 * across all of them, or the visible ones when the app hides some or the user
 * keeps some out of "latest" on the server.
 */
export const latestParents = (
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

/**
 * Films and episodes by the date they were added, newest first, played or not:
 * Recently added, and (unplayed episodes) New for you. Jellyfin's
 * `/Items/Latest` is not used: asked without a library it answered with two
 * series from one library on a server with several.
 */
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

/** The server feed failed or was slow this session: the device merges. */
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
  /** Nothing to show yet, and still asking: skeletons. */
  loading: boolean;
  /** Every request failed and nothing is cached. */
  error: boolean;
  /** Where the rows came from, for the logs and the specs. */
  source: "device" | "server";
  /** Shows marked favourite: the hero's follow button starts from it. */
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

  // ----------------------------------------------------- the server's feeds
  const homeFeature: HomeFeature | undefined = useAtomValue(
    currentCapabilitiesAtom,
  )?.home;
  const manhwa = useManhwaContext();
  const manhwaVisible = useAtomValue(manhwaTabVisibleAtom);
  const [fellBack, setFellBack] = useState(() =>
    server ? serverFeedFallback.has(server) : false,
  );
  // S1 authenticates as the bridge session does (brief §7.2): without one
  // ready, the device merges.
  const useServer = Boolean(homeFeature && manhwa.ready && server && !fellBack);

  const serverFeed = useQuery({
    queryKey: homeQueryKey("serverFeed", server, userId),
    enabled: useServer,
    staleTime: HOME_STALE_MS,
    retry: false,
    queryFn: async ({ signal }) => {
      const feature = homeFeature!;
      try {
        return await withTimeout(async (timeoutSignal) => {
          const [continueBody, newBody] = await Promise.all([
            manhwa.session!.requestJson(feature.continueUrl, {
              signal: timeoutSignal,
            }),
            manhwa.session!.requestJson(feature.newUrl, {
              signal: timeoutSignal,
            }),
          ]);
          return {
            continue: parseServerFeed(
              continueBody,
              feature.continueUrl,
              "continue",
            ),
            newForYou: parseServerFeed(newBody, feature.newUrl, "new"),
          };
        }, signal);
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

  // ------------------------------------------------------ Jellyfin, at once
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

  const favoriteSeries = useQuery({
    ...video("favoriteSeries"),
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

  // Recently added stays on the device with a server feed too (brief §7.1).
  const views = useQuery({
    ...userViewsQuery(api, userId),
    enabled: ready,
  });
  // Upstream's Home kept the hidden views hidden across Jellyfin 12's id change.
  useRemapHiddenLibraries(views.data, userId);
  const hidden = settings.hiddenLibraries ?? [];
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
    // Only libraries kept out make this wait for the views.
    enabled: ready && (parents === undefined || views.isSuccess),
    staleTime: HOME_STALE_MS,
    queryFn: () => fetchRecent(api!, userId!, parents),
  });
  // New for you's candidates: episodes not watched yet.
  const latestEpisodes = useMemo(
    () =>
      (latest.data ?? []).filter(
        (item) => item.Type === "Episode" && !item.UserData?.Played,
      ),
    [latest.data],
  );

  // ---------------------------------------------------------- the bridge
  const manhwaLibrary = useQuery({
    queryKey: homeQueryKey("manhwa", manhwa.server, manhwa.userId),
    enabled: manhwa.ready && deviceMerges,
    staleTime: HOME_STALE_MS,
    retry: retryManhwaQuery,
    retryDelay: manhwaRetryDelay,
    queryFn: async ({ signal }) => {
      const url = manhwa.feature!.libraryUrl;
      const series = parseLibrary(
        await manhwa.session!.requestJson(url, { signal }),
        url,
      );
      // Read opens at once on what Home just read.
      queryClient.setQueryData(
        manhwaQueryKeys.library(manhwa.server, manhwa.userId),
        series,
      );
      return series;
    },
  });

  // ------------------------------------------------------------ the feed
  // "New" is measured from when the answers came, not from each render.
  const now = Math.max(
    resume.dataUpdatedAt,
    nextUp.dataUpdatedAt,
    latest.dataUpdatedAt,
    manhwaLibrary.dataUpdatedAt,
  );
  // Where the reader last was, when the bridge's library still lags (M10).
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

  // Remove from Continue (M10): the titles hidden on this device leave
  // Continue, and the hero fills its pages from what is left.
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

  // The rows Continue and the hero stand on: until they answer (or fail),
  // skeletons, so the first rows do not reorder under the thumb.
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
      [favoriteSeries, deviceMerges],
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
