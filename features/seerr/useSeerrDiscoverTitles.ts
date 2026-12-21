import { useInfiniteQuery } from "@tanstack/react-query";
import uniqBy from "lodash/uniqBy";
import { useMemo } from "react";
import { nextResultsPage } from "@/features/seerr/search";
import {
  DiscoverSliderType,
  type MovieResult,
  type TvResult,
} from "@/features/seerr/types";
import { Endpoints, useSeerr } from "@/features/seerr/useSeerr";

export type SeerrTitlesSource =
  | {
      kind: "genre";
      type: DiscoverSliderType;
      id: string;
      /** The whole query (genre, order, limits); else the genre alone. */
      params?: Record<string, string | number>;
    }
  | { kind: "company"; type: DiscoverSliderType; id: string }
  | {
      /** One of Discover's rows, `id` its key. */
      kind: "discover";
      type?: undefined;
      id: string;
      endpoint: string;
      params: Record<string, string | number>;
    };

const endpointOf = (
  source: SeerrTitlesSource,
): { endpoint: string; params: Record<string, unknown> } => {
  if (source.kind === "discover")
    return { endpoint: source.endpoint, params: source.params };
  // The type arrives as a string when it came through a route's params.
  const type = Number(source.type);
  if (source.kind === "genre")
    return {
      endpoint:
        type === DiscoverSliderType.MOVIE_GENRES
          ? Endpoints.DISCOVER_MOVIES
          : Endpoints.DISCOVER_TV,
      params: source.params ?? { genre: source.id },
    };
  return {
    endpoint: `${
      type === DiscoverSliderType.NETWORKS
        ? Endpoints.DISCOVER_TV_NETWORK
        : Endpoints.DISCOVER_MOVIES_STUDIO
    }/${source.id}`,
    params: {},
  };
};

export const useSeerrDiscoverTitles = (source: SeerrTitlesSource) => {
  const { seerrApi, isSeerrMovieOrTvResult } = useSeerr();
  const { endpoint, params } = endpointOf(source);

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    isError,
    refetch,
    isRefetching,
  } = useInfiniteQuery({
    queryKey: [
      "seerr",
      source.kind,
      source.type,
      source.id,
      JSON.stringify(params),
    ],
    queryFn: async ({ pageParam }) =>
      seerrApi?.discover(endpoint, {
        ...params,
        page: Number(pageParam),
      }),
    enabled: !!seerrApi && !!source.id,
    initialPageParam: 1,
    // None past the last page: an endless list asked for empty ones.
    getNextPageParam: (lastPage) => nextResultsPage(lastPage),
    staleTime: 0,
  });

  const titles = useMemo(
    () =>
      uniqBy(
        data?.pages
          ?.filter((p) => p?.results.length)
          .flatMap(
            (p) => p?.results.filter((r) => isSeerrMovieOrTvResult(r)) ?? [],
          ),
        "id",
      ) as (MovieResult | TvResult)[],
    [data, isSeerrMovieOrTvResult],
  );

  return {
    titles,
    // A TV grid asks at every scroll event, which cancelled the fetch in flight.
    loadMore: () => {
      if (hasNextPage && !isFetchingNextPage) fetchNextPage();
    },
    isLoading,
    loadingMore: isFetchingNextPage,
    failed: isError && titles.length === 0,
    refetch,
    refreshing: isRefetching && !isFetchingNextPage,
  };
};
