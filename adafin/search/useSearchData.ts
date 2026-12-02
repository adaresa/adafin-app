/**
 * Search's data (M13): every source asked at once, each its own query, so
 * the fastest answer draws first and a slow one never holds the rest.
 *
 * - Typing is debounced (`useDebouncedValue`); each query takes React
 *   Query's abort signal, so a request for text the user has typed past is
 *   cancelled as its key changes (the signal is read, so React Query aborts
 *   it once nothing observes the old key).
 * - The previous answer stays on screen while the next loads
 *   (`keepPreviousData`), so results do not blink empty between keystrokes.
 * - Read's results come from the bridge's library, already on the device:
 *   no request at all.
 */
import type { Api } from "@jellyfin/sdk";
import type {
  BaseItemDto,
  BaseItemKind,
} from "@jellyfin/sdk/lib/generated-client/models";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import {
  keepPreviousData,
  useInfiniteQuery,
  useQueries,
  useQuery,
} from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useEffect, useMemo, useState } from "react";
import {
  DISCOVER_ROW_LIMIT,
  DISCOVER_STALE_MS,
  MY_REQUESTS_PAGE_SIZE,
  SEARCH_ADD_LIMIT,
  SEARCH_MORE_LIMIT,
  SEARCH_STALE_MS,
  SEARCH_WATCH_LIMIT,
} from "@/adafin/constants";
import { useManhwaLibrary } from "@/adafin/manhwa/library/queries";
import { Endpoints, type SeerrApi, useSeerr } from "@/hooks/useSeerr";
import { useServerVersion } from "@/hooks/useServerVersion";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { searchPeople } from "@/utils/jellyfin/search";
import { seerrQueryString } from "@/utils/seerr/search";
import {
  MediaType,
  type MovieDetails,
  type RequestResultsResponse,
  type Results,
  type TvDetails,
} from "@/utils/seerr/types";
import {
  isSeerrTitle,
  mergeWatch,
  notInLibrary,
  rankByTitle,
  type SeerrTitle,
  searchSeries,
} from "./model";

/** `value` once it has stopped changing for `delay` ms. */
export const useDebouncedValue = <T>(value: T, delay: number): T => {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
};

const WATCH_KINDS: { name: string; types: BaseItemKind[] }[] = [
  { name: "movies", types: ["Movie"] },
  { name: "series", types: ["Series"] },
  { name: "episodes", types: ["Episode"] },
];

/** Collections and music, asked together; people come from their own API. */
const MORE_TYPES: BaseItemKind[] = [
  "BoxSet",
  "MusicArtist",
  "MusicAlbum",
  "Audio",
  "Playlist",
];

/**
 * Jellyfin's own search (upstream's default engine). Streamystats and Marlin,
 * upstream's alternatives, stay on the TV's search page.
 */
const searchItems = async (
  api: Api,
  userId: string | undefined,
  query: string,
  types: BaseItemKind[],
  limit: number,
  signal: AbortSignal,
): Promise<BaseItemDto[]> => {
  const response = await getLibraryApi(api).getItems(
    {
      searchTerm: query,
      limit,
      includeItemTypes: types,
      recursive: true,
      userId,
      fields: ["PrimaryImageAspectRatio"],
      enableImageTypes: ["Primary", "Backdrop", "Thumb"],
      imageTypeLimit: 1,
    },
    { signal },
  );
  return response.data.Items ?? [];
};

/** Films, shows and episodes in the library matching `query`, merged. */
export const useWatchSearch = (query: string, enabled: boolean) => {
  const api = useAtomValue(apiAtom);
  const userId = useAtomValue(userAtom)?.Id;
  const on = enabled && Boolean(api) && query.length > 0;
  const answers = useQueries({
    queries: WATCH_KINDS.map(({ name, types }) => ({
      queryKey: ["search", "adafin", "watch", name, userId, query],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        searchItems(api!, userId, query, types, SEARCH_WATCH_LIMIT, signal),
      enabled: on,
      staleTime: SEARCH_STALE_MS,
      placeholderData: keepPreviousData,
      retry: 1,
    })),
  });
  const [movies, series, episodes] = answers;
  const results = useMemo(
    () =>
      mergeWatch(
        {
          movies: movies.data,
          series: series.data,
          episodes: episodes.data,
        },
        query,
      ),
    [movies.data, series.data, episodes.data, query],
  );
  return {
    ...results,
    /** No answer yet for this text from any of the three. */
    loading: on && answers.every((answer) => answer.isPending),
    /** Some answer is still for older text, or on its way. */
    fetching: on && answers.some((a) => a.isFetching || a.isPlaceholderData),
    failed: on && answers.every((answer) => answer.isError),
    refetch: () => Promise.all(answers.map((answer) => answer.refetch())),
  };
};

/** People, collections and music matching `query`, best name first. */
export const useMoreSearch = (query: string, enabled: boolean) => {
  const api = useAtomValue(apiAtom);
  const userId = useAtomValue(userAtom)?.Id;
  const serverVersion = useServerVersion();
  const on = enabled && Boolean(api) && query.length > 0;
  const [people, other] = useQueries({
    queries: [
      {
        queryKey: ["search", "adafin", "people", userId, query, serverVersion],
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          searchPeople({ api, userId, query, serverVersion, signal }),
        enabled: on,
        staleTime: SEARCH_STALE_MS,
        placeholderData: keepPreviousData,
        retry: 1,
      },
      {
        queryKey: ["search", "adafin", "more", userId, query],
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          searchItems(
            api!,
            userId,
            query,
            MORE_TYPES,
            SEARCH_MORE_LIMIT,
            signal,
          ),
        enabled: on,
        staleTime: SEARCH_STALE_MS,
        placeholderData: keepPreviousData,
        retry: 1,
      },
    ],
  });
  const items = useMemo(
    () =>
      rankByTitle(
        [...(people.data ?? []), ...(other.data ?? [])],
        (item) => item.Name ?? "",
        query,
      ).slice(0, SEARCH_MORE_LIMIT),
    [people.data, other.data, query],
  );
  return { items };
};

/** The bridge's series matching `query`: the library on the device, filtered. */
export const useReadSearch = (query: string, enabled: boolean) => {
  const library = useManhwaLibrary();
  const series = useMemo(
    () => (enabled ? searchSeries(library.data ?? [], query) : []),
    [enabled, library.data, query],
  );
  return {
    series,
    loading: enabled && query.length > 0 && library.isPending,
  };
};

/**
 * Seerr's first page of results for `query`. Through the client's own axios
 * so the request takes the abort signal; the query string is upstream's
 * (`seerrQueryString`), which Seerr's validator accepts.
 */
const searchSeerrPage = async (
  api: SeerrApi,
  query: string,
  signal: AbortSignal,
): Promise<Results[]> => {
  const { data } = await api.axios.get<{ results?: Results[] }>(
    `${Endpoints.API_V1}${Endpoints.SEARCH}?${seerrQueryString({ query, page: 1 })}`,
    { signal },
  );
  return Array.isArray(data?.results) ? data.results : [];
};

/** Seerr's films and shows for `query` that the library lacks. */
export const useAddSearch = (
  query: string,
  enabled: boolean,
  libraryIds: ReadonlySet<string>,
) => {
  const { seerrApi } = useSeerr();
  const on = enabled && Boolean(seerrApi) && query.length > 0;
  // "seerr" second: a request marks it stale (touchedByRequest), so a
  // status changed from the sheet shows here when it closes.
  const answer = useQuery({
    queryKey: ["search", "seerr", "adafin", query],
    queryFn: ({ signal }) => searchSeerrPage(seerrApi!, query, signal),
    enabled: on,
    staleTime: SEARCH_STALE_MS,
    placeholderData: keepPreviousData,
    retry: 1,
  });
  const titles = useMemo(
    () => notInLibrary(answer.data, libraryIds, SEARCH_ADD_LIMIT),
    [answer.data, libraryIds],
  );
  return {
    titles,
    loading: on && answer.isPending,
    failed: on && answer.isError,
  };
};

export type DiscoverRowKey =
  | "trending"
  | "popular_movies"
  | "popular_tv"
  | "upcoming_movies"
  | "upcoming_tv";

const today = () => new Date().toISOString().split("T")[0];

/** The rows the brief names, asked as upstream's Discover asks for them. */
const DISCOVER_ROWS: {
  key: DiscoverRowKey;
  endpoint: string;
  params?: () => Record<string, string>;
}[] = [
  { key: "trending", endpoint: Endpoints.DISCOVER_TRENDING },
  { key: "popular_movies", endpoint: Endpoints.DISCOVER_MOVIES },
  { key: "popular_tv", endpoint: Endpoints.DISCOVER_TV },
  {
    key: "upcoming_movies",
    endpoint: Endpoints.DISCOVER_MOVIES,
    params: () => ({ primaryReleaseDateGte: today() }),
  },
  {
    key: "upcoming_tv",
    endpoint: Endpoints.DISCOVER_TV,
    params: () => ({ firstAirDateGte: today() }),
  },
];

export interface DiscoverRow {
  key: DiscoverRowKey;
  titles: SeerrTitle[];
  loading: boolean;
}

/** Trending, popular and upcoming films and shows, the rows in parallel. */
export const useDiscover = (enabled: boolean): DiscoverRow[] => {
  const { seerrApi } = useSeerr();
  const on = enabled && Boolean(seerrApi);
  const answers = useQueries({
    queries: DISCOVER_ROWS.map((row) => ({
      // "discover" second: a request marks these stale too.
      queryKey: [
        "seerr",
        "discover",
        "adafin",
        row.key,
        seerrApi?.axios.defaults.baseURL,
      ],
      queryFn: async () => {
        const page = await seerrApi!.discover(row.endpoint, {
          page: 1,
          ...row.params?.(),
        });
        return (page?.results ?? [])
          .filter(isSeerrTitle)
          .slice(0, DISCOVER_ROW_LIMIT);
      },
      enabled: on,
      staleTime: DISCOVER_STALE_MS,
      retry: 1,
    })),
  });
  return DISCOVER_ROWS.map((row, index) => ({
    key: row.key,
    titles: answers[index]?.data ?? [],
    loading: on && Boolean(answers[index]?.isPending),
  }));
};

/** The signed-in user's Seerr requests, newest first, a page at a time. */
export const useMyRequests = (enabled: boolean) => {
  const { seerrApi, seerrUser } = useSeerr();
  const userId = seerrUser?.id;
  return useInfiniteQuery({
    // "requests" second: a request, approval or decline marks it stale.
    queryKey: ["seerr", "requests", "adafin", userId],
    queryFn: async ({ pageParam, signal }) => {
      const { data } = await seerrApi!.axios.get<RequestResultsResponse>(
        Endpoints.API_V1 + Endpoints.REQUEST,
        {
          params: {
            take: MY_REQUESTS_PAGE_SIZE,
            skip: pageParam,
            filter: "all",
            sort: "added",
            requestedBy: userId,
          },
          signal,
        },
      );
      return data;
    },
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const info = last?.pageInfo;
      return info?.page !== undefined &&
        info.pages !== undefined &&
        info.page < info.pages
        ? pages.length * MY_REQUESTS_PAGE_SIZE
        : undefined;
    },
    enabled: enabled && Boolean(seerrApi) && userId !== undefined,
    staleTime: SEARCH_STALE_MS,
  });
};

export type SeerrTitleDetails = MovieDetails | TvDetails;

/**
 * A film's or show's details from Seerr: its status, seasons and requests.
 * Keyed as upstream's title page keys them, so both share the answer and a
 * request marks it stale.
 */
export const useSeerrDetails = (
  mediaType: MediaType | undefined,
  tmdbId: number | undefined,
) => {
  const { seerrApi } = useSeerr();
  return useQuery<SeerrTitleDetails | undefined>({
    queryKey: ["seerr", "detail", mediaType, tmdbId],
    queryFn: async () =>
      mediaType === MediaType.MOVIE
        ? seerrApi?.movieDetails(tmdbId!)
        : seerrApi?.tvDetails(tmdbId!),
    enabled: Boolean(seerrApi) && Boolean(mediaType) && tmdbId !== undefined,
    staleTime: SEARCH_STALE_MS,
  });
};
