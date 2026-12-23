// Every source is its own query, so a slow one never holds the rest. Each
// query reads React Query's abort signal, so text typed past is cancelled.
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
import { useMemo } from "react";
import {
  DISCOVER_ROW_LIMIT,
  DISCOVER_STALE_MS,
  GENRES_STALE_MS,
  MY_REQUESTS_PAGE_SIZE,
  REQUESTS_WAITING_REFRESH_MS,
  SEARCH_ADD_LIMIT,
  SEARCH_MORE_LIMIT,
  SEARCH_STALE_MS,
  SEARCH_WATCH_LIMIT,
} from "@/constants/Search";
import { SEERR_DOWNLOAD_REFRESH_MS } from "@/constants/Seerr";
import { useManhwaLibrary } from "@/features/manhwa/library/queries";
import { requestDownloads } from "@/features/seerr/requestCard";
import { seerrQueryString } from "@/features/seerr/search";
import { genresOf } from "@/features/seerr/sliders";
import {
  type GenreSliderItem,
  type MediaRequest,
  MediaType,
  type MovieDetails,
  type RequestResultsResponse,
  type Results,
  type TvDetails,
} from "@/features/seerr/types";
import { Endpoints, type SeerrApi, useSeerr } from "@/features/seerr/useSeerr";
import { useServerVersion } from "@/hooks/useServerVersion";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { searchPeople } from "@/utils/jellyfin/search";
import { DISCOVER_ROWS, type DiscoverRowKey, today } from "./discoverRows";
import type { GenreMedia } from "./genres";
import {
  isSeerrTitle,
  mergeWatch,
  notInLibrary,
  rankByTitle,
  type SeerrTitle,
  searchSeries,
} from "./model";
import { requestRowState } from "./requestStatus";

const WATCH_KINDS: { name: string; types: BaseItemKind[] }[] = [
  { name: "movies", types: ["Movie"] },
  { name: "series", types: ["Series"] },
  { name: "episodes", types: ["Episode"] },
];

// People come from their own API.
const MORE_TYPES: BaseItemKind[] = [
  "BoxSet",
  "MusicArtist",
  "MusicAlbum",
  "Audio",
  "Playlist",
];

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
    loading: on && answers.every((answer) => answer.isPending),
    // Some answer is still for older text, or on its way.
    fetching: on && answers.some((a) => a.isFetching || a.isPlaceholderData),
    failed: on && answers.every((answer) => answer.isError),
    refetch: () => Promise.all(answers.map((answer) => answer.refetch())),
  };
};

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

// The bridge's library is already on the device: no request.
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

// Through the client's own axios so the request takes the abort signal.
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

export interface DiscoverRow {
  key: DiscoverRowKey;
  media?: MediaType;
  titles: SeerrTitle[];
  loading: boolean;
}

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
          ...row.params?.(today()),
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
    media: row.media,
    titles: answers[index]?.data ?? [],
    loading: on && Boolean(answers[index]?.isPending),
  }));
};

export interface GenreRow {
  media: GenreMedia;
  genres: GenreSliderItem[];
  loading: boolean;
}

/** Seerr's movie genres and show genres, each with a backdrop for its tile. */
export const useGenres = (enabled: boolean): GenreRow[] => {
  const { seerrApi } = useSeerr();
  const on = enabled && Boolean(seerrApi);
  const media = [MediaType.MOVIE, MediaType.TV] as const;
  const answers = useQueries({
    queries: media.map((kind) => ({
      // Not "discover" second: a request changes no genre.
      queryKey: [
        "seerr",
        "genreslider",
        "adafin",
        kind,
        seerrApi?.axios.defaults.baseURL,
      ],
      queryFn: async () =>
        seerrApi!.getGenreSliders(
          kind === MediaType.MOVIE ? Endpoints.MOVIE : Endpoints.TV,
        ),
      // genresOf again: the persisted answer may predate the client's check.
      select: genresOf,
      enabled: on,
      staleTime: GENRES_STALE_MS,
      retry: 1,
    })),
  });
  return media.map((kind, index) => ({
    media: kind,
    genres: answers[index]?.data ?? [],
    loading: on && Boolean(answers[index]?.isPending),
  }));
};

/** Often while something downloads, now and then while something may start to. */
const requestsPoll = (requests: readonly MediaRequest[]): number | false => {
  const states = requests.map(requestRowState);
  if (
    requests.some(
      (request, index) =>
        states[index] !== "available" && requestDownloads(request).length > 0,
    )
  ) {
    return SEERR_DOWNLOAD_REFRESH_MS;
  }
  return states.includes("approved") ? REQUESTS_WAITING_REFRESH_MS : false;
};

/** `follow`: keep them fresh while a screen in front shows them. */
export const useMyRequests = (enabled: boolean, follow = false) => {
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
    refetchInterval: (query) =>
      follow
        ? requestsPoll(
            (query.state.data?.pages ?? []).flatMap(
              (page) => page?.results ?? [],
            ) as MediaRequest[],
          )
        : false,
  });
};

export type SeerrTitleDetails = MovieDetails | TvDetails;

// Keyed as the Seerr title page keys them, so both share the answer.
export const seerrDetailsKey = (
  mediaType: MediaType | undefined,
  tmdbId: number | undefined,
) => ["seerr", "detail", mediaType, tmdbId];

export const fetchSeerrDetails = (
  api: SeerrApi,
  mediaType: MediaType,
  tmdbId: number,
): Promise<SeerrTitleDetails> =>
  mediaType === MediaType.MOVIE
    ? api.movieDetails(tmdbId)
    : api.tvDetails(tmdbId);

export const useSeerrDetails = (
  mediaType: MediaType | undefined,
  tmdbId: number | undefined,
  {
    followDownloads = false,
  }: {
    /** Ask again while it downloads, for a page that shows how far it is. */
    followDownloads?: boolean;
  } = {},
) => {
  const { seerrApi } = useSeerr();
  return useQuery<SeerrTitleDetails | undefined>({
    queryKey: seerrDetailsKey(mediaType, tmdbId),
    queryFn: async () =>
      seerrApi ? fetchSeerrDetails(seerrApi, mediaType!, tmdbId!) : undefined,
    enabled: Boolean(seerrApi) && Boolean(mediaType) && tmdbId !== undefined,
    staleTime: SEARCH_STALE_MS,
    refetchInterval: (query) =>
      followDownloads &&
      (query.state.data?.mediaInfo?.downloadStatus ?? []).length > 0
        ? SEERR_DOWNLOAD_REFRESH_MS
        : false,
  });
};
