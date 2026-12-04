import type { Api } from "@jellyfin/sdk";
import type {
  BaseItemDto,
  BaseItemKind,
} from "@jellyfin/sdk/lib/generated-client/models";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Platform } from "react-native";
import { searchSeerr } from "@/features/seerr/search";
import { loadDiscoverSliders } from "@/features/seerr/sliders";
import type {
  MovieResult,
  PersonResult,
  TvResult,
} from "@/features/seerr/types";
import { MediaType } from "@/features/seerr/types";
import type { SeerrApi } from "@/features/seerr/useSeerr";
import type { Settings } from "@/utils/atoms/settings";
import { searchPeople, searchStudios } from "@/utils/jellyfin/search";
import {
  type LibrarySort,
  type SeerrSearchSort,
  type SortOrder,
  sortLibraryResults,
  sortSeerrResults,
} from "./searchSort";
import { searchMusic, searchWithEngine } from "./tvSearchEngines";

/**
 * The TV page's Library results, one query per section, in the order
 * picked. The people and studio requests are covered by
 * utils/jellyfin/search.test.ts.
 */
export const useTVLibrarySearch = ({
  api,
  userId,
  settings,
  searchEngine,
  serverVersion,
  query,
  enabled,
  librarySort,
  librarySortOrder,
}: {
  api: Api | null;
  userId: string | undefined;
  settings: Settings | null | undefined;
  searchEngine: Settings["searchEngine"];
  serverVersion: string | null | undefined;
  query: string;
  enabled: boolean;
  librarySort: LibrarySort;
  librarySortOrder: SortOrder;
}) => {
  const on = enabled && query.length > 0;
  const engine = (types: BaseItemKind[], signal: AbortSignal) =>
    searchWithEngine(
      { api, userId, query, types, signal },
      settings,
      searchEngine,
    );
  const music = (types: BaseItemKind[], signal: AbortSignal) =>
    searchMusic({ api, userId, query, types, signal });

  const { data: moviesFound, isFetching: l1 } = useQuery({
    queryKey: ["search", "movies", query],
    queryFn: ({ signal }) => engine(["Movie"], signal),
    enabled: on,
  });

  const { data: seriesFound, isFetching: l2 } = useQuery({
    queryKey: ["search", "series", query],
    queryFn: ({ signal }) => engine(["Series"], signal),
    enabled: on,
  });

  const { data: episodesFound, isFetching: l3 } = useQuery({
    queryKey: ["search", "episodes", query],
    queryFn: ({ signal }) => engine(["Episode"], signal),
    enabled: on,
  });

  const { data: collectionsFound, isFetching: l7 } = useQuery({
    queryKey: ["search", "collections", query],
    queryFn: ({ signal }) => engine(["BoxSet"], signal),
    enabled: on,
  });

  // Jellyfin's own search asks the Persons API, which can leave the musicians
  // out. Marlin and Streamystats rank people themselves.
  const { data: actorsFound, isFetching: l8 } = useQuery({
    // The version picks between two ways of leaving the musicians out, which
    // do not answer alike.
    queryKey: ["search", "actors", searchEngine, query, serverVersion],
    queryFn: ({ signal }) =>
      searchEngine === "Jellyfin"
        ? searchPeople({ api, userId, query, serverVersion, signal })
        : engine(["Person"], signal),
    enabled: on,
  });

  // Always Jellyfin: neither Marlin nor Streamystats indexes studios.
  const { data: studiosFound, isFetching: l13 } = useQuery({
    queryKey: ["search", "studios", query],
    queryFn: ({ signal }) => searchStudios({ api, userId, query, signal }),
    enabled: on,
  });

  const { data: artistsFound, isFetching: l9 } = useQuery({
    queryKey: ["search", "artists", query],
    queryFn: ({ signal }) => music(["MusicArtist"], signal),
    enabled: on,
  });

  const { data: albumsFound, isFetching: l10 } = useQuery({
    queryKey: ["search", "albums", query],
    queryFn: ({ signal }) => music(["MusicAlbum"], signal),
    enabled: on,
  });

  const { data: songsFound, isFetching: l11 } = useQuery({
    queryKey: ["search", "songs", query],
    queryFn: ({ signal }) => music(["Audio"], signal),
    enabled: on,
  });

  const { data: playlistsFound, isFetching: l12 } = useQuery({
    queryKey: ["search", "playlists", query],
    queryFn: ({ signal }) => music(["Playlist"], signal),
    enabled: on,
  });

  const results = useMemo(() => {
    const sorted = (items?: BaseItemDto[]) =>
      sortLibraryResults(items, librarySort, librarySortOrder);
    return {
      movies: sorted(moviesFound),
      series: sorted(seriesFound),
      episodes: sorted(episodesFound),
      collections: sorted(collectionsFound),
      actors: sorted(actorsFound),
      studios: sorted(studiosFound),
      artists: sorted(artistsFound),
      albums: sorted(albumsFound),
      songs: sorted(songsFound),
      playlists: sorted(playlistsFound),
    };
  }, [
    moviesFound,
    seriesFound,
    episodesFound,
    collectionsFound,
    actorsFound,
    studiosFound,
    artistsFound,
    albumsFound,
    songsFound,
    playlistsFound,
    librarySort,
    librarySortOrder,
  ]);

  const noResults = useMemo(
    () => !Object.values(results).some((items) => items?.length),
    [results],
  );

  const loading = useMemo(() => {
    return l1 || l2 || l3 || l7 || l8 || l9 || l10 || l11 || l12 || l13;
  }, [l1, l2, l3, l7, l8, l9, l10, l11, l12, l13]);

  return { results, noResults, loading };
};

/**
 * Seerr's answers for the TV page's Discover tab, sorted as the phone sorts
 * them, and its rows while nothing is typed.
 */
export const useTVSeerrSearch = ({
  seerrApi,
  query,
  enabled,
  seerrOrderBy,
  seerrSortOrder,
}: {
  seerrApi: SeerrApi | undefined;
  query: string;
  enabled: boolean;
  seerrOrderBy: SeerrSearchSort;
  seerrSortOrder: SortOrder;
}) => {
  const { data: seerrTVResults, isFetching: loading } = useQuery({
    queryKey: ["search", "seerr", "tv", query],
    queryFn: async () => {
      return await searchSeerr(seerrApi, query);
    },
    enabled: Platform.isTV && !!seerrApi && enabled && query.length > 0,
  });

  const movies = useMemo(
    () =>
      sortSeerrResults(
        seerrTVResults?.filter(
          (r) => r.mediaType === MediaType.MOVIE,
        ) as MovieResult[],
        seerrOrderBy,
        seerrSortOrder,
        (m) => m?.title,
        query,
      ),
    [seerrTVResults, seerrOrderBy, seerrSortOrder, query],
  );

  const tv = useMemo(
    () =>
      sortSeerrResults(
        seerrTVResults?.filter(
          (r) => r.mediaType === MediaType.TV,
        ) as TvResult[],
        seerrOrderBy,
        seerrSortOrder,
        (t) => t?.name,
        query,
      ),
    [seerrTVResults, seerrOrderBy, seerrSortOrder, query],
  );

  const persons = useMemo(
    () =>
      sortSeerrResults(
        seerrTVResults?.filter(
          (r) => r.mediaType === "person",
        ) as PersonResult[],
        seerrOrderBy,
        seerrSortOrder,
        (p) => p?.name,
        query,
      ),
    [seerrTVResults, seerrOrderBy, seerrSortOrder, query],
  );

  const noResults = useMemo(() => {
    return !movies?.length && !tv?.length && !persons?.length;
  }, [movies, tv, persons]);

  const { data: discoverSliders } = useQuery({
    queryKey: ["search", "seerr", "discoverSettings", "tv"],
    queryFn: () => loadDiscoverSliders(seerrApi),
    enabled: Platform.isTV && !!seerrApi && enabled && query.length === 0,
  });

  return { movies, tv, persons, loading, noResults, discoverSliders };
};

/** Where a Seerr film or show found on TV opens: its request page. */
export const seerrTitleRoute = (
  seerrApi: SeerrApi | undefined,
  item: MovieResult | TvResult,
  mediaTitle: string | undefined,
  date: string | undefined,
  mediaType: MediaType.MOVIE | MediaType.TV,
) => ({
  pathname: "/(auth)/(tabs)/(search)/seerr/page" as const,
  params: {
    mediaTitle,
    releaseYear: String(new Date(date || "").getFullYear()),
    canRequest: "true",
    posterSrc:
      seerrApi?.imageProxy(item.posterPath, "w600_and_h900_bestv2") || "",
    mediaType,
    id: String(item.id),
    backdropPath: item.backdropPath || "",
    overview: item.overview || "",
  },
});
