import type { Api } from "@jellyfin/sdk";
import type {
  BaseItemDto,
  BaseItemKind,
} from "@jellyfin/sdk/lib/generated-client/models";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Platform } from "react-native";
import { TV_SEARCH_ADD_LIMIT } from "@/constants/Search";
import { searchSeerr } from "@/features/seerr/search";
import { loadDiscoverSliders } from "@/features/seerr/sliders";
import type { PersonResult } from "@/features/seerr/types";
import type { SeerrApi } from "@/features/seerr/useSeerr";
import type { Settings } from "@/utils/atoms/settings";
import { searchPeople, searchStudios } from "@/utils/jellyfin/search";
import {
  normalizeTitle,
  notInLibrary,
  type SeerrTitle,
  seerrTitleName,
} from "./model";
import {
  type LibrarySort,
  seerrTitleDate,
  sortLibraryResults,
  sortSeerrTitles,
} from "./searchSort";
import { searchMusic, searchWithEngine } from "./tvSearchEngines";

const BROWSE_LIMIT = 20;
const BROWSE_STALE_MS = 60 * 60_000;

export const useTVLibrarySearch = ({
  api,
  userId,
  settings,
  searchEngine,
  serverVersion,
  query,
  librarySort,
}: {
  api: Api | null;
  userId: string | undefined;
  settings: Settings | null | undefined;
  searchEngine: Settings["searchEngine"];
  serverVersion: string | null | undefined;
  query: string;
  librarySort: LibrarySort;
}) => {
  const on = query.length > 0;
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

  // Jellyfin's Persons API can leave the musicians out. Marlin and Streamystats
  // rank people themselves.
  const { data: actorsFound, isFetching: l8 } = useQuery({
    // The version picks between two ways of leaving the musicians out.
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
      sortLibraryResults(items, librarySort);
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

/** Without a photo, only someone the search names in full: a surname finds a row of blanks. */
export const photographedPersons = (
  found: { mediaType: string }[] | undefined,
  query: string,
) => {
  const asked = normalizeTitle(query);
  return ((found ?? []) as PersonResult[]).filter(
    ({ mediaType, profilePath, name }) =>
      mediaType === "person" &&
      (Boolean(profilePath) || normalizeTitle(name ?? "") === asked),
  );
};

/** Some of the library's own films and shows, for a start page with nothing to request. */
export const useTVLibraryBrowse = (
  api: Api | null,
  userId: string | undefined,
  enabled: boolean,
) => {
  const { data, isLoading } = useQuery({
    queryKey: ["search", "browse", userId],
    queryFn: async ({ signal }) => {
      const some = async (type: BaseItemKind) =>
        (
          await getLibraryApi(api!).getItems(
            {
              userId,
              recursive: true,
              includeItemTypes: [type],
              sortBy: ["Random"],
              limit: BROWSE_LIMIT,
              enableTotalRecordCount: false,
            },
            { signal },
          )
        ).data.Items ?? [];
      const [movies, series] = await Promise.all([
        some("Movie"),
        some("Series"),
      ]);
      return { movies, series };
    },
    enabled: enabled && !!api && !!userId,
    // Drawn at random: another draw soon after would move them under the remote.
    staleTime: BROWSE_STALE_MS,
  });
  return { ...data, loading: isLoading };
};

/** What Seerr knows and the library lacks, and without a query its rows to browse. */
export const useTVSeerrSearch = ({
  seerrApi,
  query,
  libraryIds,
  sort,
}: {
  seerrApi: SeerrApi | undefined;
  query: string;
  /** The films and shows the library found for it. */
  libraryIds: ReadonlySet<string>;
  sort: LibrarySort;
}) => {
  const on = Platform.isTV && !!seerrApi;
  const { data: found, isFetching } = useQuery({
    queryKey: ["search", "seerr", "tv", query],
    queryFn: () => searchSeerr(seerrApi, query),
    enabled: on && query.length > 0,
  });
  const titles = useMemo(
    () =>
      sortSeerrTitles(
        notInLibrary(found, libraryIds, TV_SEARCH_ADD_LIMIT),
        sort,
        query,
      ),
    [found, libraryIds, sort, query],
  );
  const persons = useMemo(
    () => photographedPersons(found, query),
    [found, query],
  );

  const { data: discoverSliders, isLoading: discoverLoading } = useQuery({
    queryKey: ["search", "seerr", "discoverSettings", "tv"],
    queryFn: () => loadDiscoverSliders(seerrApi),
    enabled: on && query.length === 0,
  });

  return {
    titles,
    persons,
    loading: isFetching,
    discoverSliders,
    discoverLoading,
  };
};

export const seerrTitleRoute = (
  seerrApi: SeerrApi | undefined,
  item: SeerrTitle,
) => ({
  pathname: "/(auth)/(tabs)/(search)/seerr/page" as const,
  params: {
    mediaTitle: seerrTitleName(item),
    releaseYear: String(new Date(seerrTitleDate(item) || "").getFullYear()),
    canRequest: "true",
    posterSrc:
      seerrApi?.imageProxy(item.posterPath, "w600_and_h900_bestv2") || "",
    mediaType: item.mediaType,
    id: String(item.id),
    backdropPath: item.backdropPath || "",
    overview: item.overview || "",
  },
});
