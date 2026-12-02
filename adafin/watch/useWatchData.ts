/**
 * The Watch tab's overview data (M10, design brief §2): Up next, a shelf per
 * Movies and Shows library, and what the chips need. Every request goes out at
 * once, under upstream's persisted `home` family (`homeQueryKey`), so a launch
 * draws the last Watch at once and playback refreshes it as it does Home.
 * Up next reads the very answers Home's Continue reads.
 */
import type { Api } from "@jellyfin/sdk";
import type {
  BaseItemDto,
  BaseItemKind,
} from "@jellyfin/sdk/lib/generated-client/models";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useMemo } from "react";
import {
  HOME_STALE_MS,
  WATCH_SHELF_LIMIT,
  WATCH_UP_NEXT_LIMIT,
} from "@/adafin/constants";
import { type HomeEntry, mergeContinue } from "@/adafin/home/feed";
import {
  fetchNextUp,
  fetchRecentlyPlayed,
  fetchResume,
  homeQueryKey,
  userViewsQuery,
} from "@/adafin/home/useHomeFeed";
import { useRemapHiddenLibraries } from "@/hooks/useRemapHiddenLibraries";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { useSettings } from "@/utils/atoms/settings";
import { showsWatchlists } from "@/utils/tvTabs";

/** The kinds a shelf lists, by library type. */
export const SHELF_TYPES = {
  movies: "Movie",
  tvshows: "Series",
} as const satisfies Record<string, BaseItemKind>;
export type ShelfCollection = keyof typeof SHELF_TYPES;
/** A Movies or Shows library: it gets a shelf, and a grid behind it. */
export type ShelfLibrary = BaseItemDto & { CollectionType: ShelfCollection };

/** What upstream's favourites page lists: the chip shows when any exists. */
const FAVORITE_TYPES: BaseItemKind[] = [
  "Series",
  "Movie",
  "Video",
  "BoxSet",
  "Playlist",
];

export const isShelfLibrary = (view: BaseItemDto): view is ShelfLibrary =>
  view.CollectionType === "movies" || view.CollectionType === "tvshows";

/**
 * The libraries Watch shows, in the server's order: not hidden in the app,
 * and not books, which upstream's library list left out too.
 */
export const visibleLibraries = (
  views: readonly BaseItemDto[] | null | undefined,
  hidden: readonly string[],
): BaseItemDto[] =>
  (views ?? []).filter(
    (view) =>
      view.Id && !hidden.includes(view.Id) && view.CollectionType !== "books",
  );

/**
 * Up next (brief §2.1): each show you are watching once, the episode in
 * progress or else the next one, most recent first. Films stay on Home.
 */
export const upNextEntries = (
  resume: readonly BaseItemDto[],
  nextUp: readonly BaseItemDto[],
  recentlyPlayed: readonly BaseItemDto[],
  limit = WATCH_UP_NEXT_LIMIT,
): HomeEntry[] =>
  mergeContinue(
    {
      resume: resume.filter((item) => item.Type === "Episode"),
      nextUp: [...nextUp],
      recentlyPlayed: [...recentlyPlayed],
    },
    undefined,
    limit,
  );

export interface Shelf {
  library: ShelfLibrary;
  items: BaseItemDto[];
  /** Every title of the library's kind, for the header's count. */
  total?: number;
  loading: boolean;
}

const fetchShelf = async (api: Api, userId: string, library: ShelfLibrary) => {
  const { data } = await getLibraryApi(api).getItems({
    userId,
    parentId: library.Id ?? undefined,
    recursive: true,
    includeItemTypes: [SHELF_TYPES[library.CollectionType]],
    sortBy: ["DateCreated", "SortName"],
    sortOrder: ["Descending"],
    limit: WATCH_SHELF_LIMIT,
    fields: ["PrimaryImageAspectRatio", "DateCreated"],
    imageTypeLimit: 1,
    enableImageTypes: ["Primary", "Backdrop", "Thumb"],
    enableUserData: true,
  });
  return { items: data.Items ?? [], total: data.TotalRecordCount };
};

export const useWatchData = () => {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const userId = user?.Id ?? undefined;
  const server = api?.basePath;
  const ready = Boolean(api && userId);
  const { settings } = useSettings();

  const views = useQuery({ ...userViewsQuery(api, userId), enabled: ready });
  useRemapHiddenLibraries(views.data, userId);
  const hidden = settings.hiddenLibraries ?? EMPTY;
  const libraries = useMemo(
    () => visibleLibraries(views.data, hidden),
    [views.data, hidden],
  );
  const shelfLibraries = useMemo(
    () => libraries.filter(isShelfLibrary),
    [libraries],
  );

  // Home's own queries: one request feeds Continue and Up next.
  const home = (part: string) => ({
    queryKey: homeQueryKey(part, server, userId),
    enabled: ready,
    staleTime: HOME_STALE_MS,
  });
  const resume = useQuery({
    ...home("resume"),
    queryFn: () => fetchResume(api!, userId),
  });
  const nextUp = useQuery({
    ...home("nextUp"),
    queryFn: () => fetchNextUp(api!, userId),
  });
  const recentlyPlayed = useQuery({
    ...home("recentlyPlayed"),
    queryFn: () => fetchRecentlyPlayed(api!, userId),
  });
  const upNext = useMemo(
    () =>
      upNextEntries(
        resume.data ?? [],
        nextUp.data ?? [],
        recentlyPlayed.data ?? [],
      ),
    [resume.data, nextUp.data, recentlyPlayed.data],
  );

  const shelfQueries = useQueries({
    queries: shelfLibraries.map((library) => ({
      queryKey: homeQueryKey("watchShelf", server, userId, library.Id ?? ""),
      enabled: ready,
      staleTime: HOME_STALE_MS,
      queryFn: () => fetchShelf(api!, userId!, library),
    })),
  });
  const shelvesKey = shelfQueries
    .map((query) => `${query.dataUpdatedAt}:${query.isPending}`)
    .join(",");
  const shelves = useMemo<Shelf[]>(
    () =>
      shelfLibraries.map((library, index) => {
        const query = shelfQueries[index];
        return {
          library,
          items: query?.data?.items ?? [],
          total: query?.data?.total ?? undefined,
          loading: Boolean(query?.isPending && query.fetchStatus !== "idle"),
        };
      }),
    [shelfLibraries, shelvesKey],
  );

  const favorites = useQuery({
    ...home("watchFavorites"),
    queryFn: async () =>
      (
        await getLibraryApi(api!).getItems({
          userId,
          recursive: true,
          isFavorite: true,
          includeItemTypes: FAVORITE_TYPES,
          // Jellyfin 12 treats 0 as no limit.
          limit: 1,
          enableImages: false,
          enableUserData: false,
        })
      ).data.TotalRecordCount ?? 0,
  });

  const chips = useMemo(() => {
    const byType = (type: string) =>
      libraries.find((view) => view.CollectionType === type);
    return {
      favorites: (favorites.data ?? 0) > 0,
      watchlists: showsWatchlists(settings),
      collections: byType("boxsets"),
      liveTv: byType("livetv"),
    };
  }, [libraries, favorites.data, settings]);

  /** Libraries without a shelf: music, home videos, mixed folders, playlists. */
  const otherLibraries = useMemo(
    () =>
      libraries.filter(
        (view) =>
          !isShelfLibrary(view) &&
          view.CollectionType !== "boxsets" &&
          view.CollectionType !== "livetv",
      ),
    [libraries],
  );

  const refetch = async () => {
    if (!ready) return;
    await Promise.all([
      views.refetch(),
      resume.refetch(),
      nextUp.refetch(),
      recentlyPlayed.refetch(),
      favorites.refetch(),
      ...shelfQueries.map((query) => query.refetch()),
    ]);
  };

  return {
    views,
    libraries,
    shelves,
    otherLibraries,
    upNext,
    upNextLoading: resume.isPending && resume.fetchStatus !== "idle",
    chips,
    refetch,
  };
};

const EMPTY: string[] = [];
