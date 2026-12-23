import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useLocalSearchParams, useNavigation, useSegments } from "expo-router";
import { useAtom } from "jotai";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { getItemNavigation } from "@/components/common/TouchableItemRouter";
import { TV_SEARCH_DEBOUNCE_MS } from "@/constants/Search";
import type {
  MovieResult,
  PersonResult,
  TvResult,
} from "@/features/seerr/types";
import { MediaType } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import useRouter from "@/hooks/useAppRouter";
import { useServerVersion } from "@/hooks/useServerVersion";
import { useTVItemActionModal } from "@/hooks/useTVItemActionModal";
import { useTVOptionModal } from "@/hooks/useTVOptionModal";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { useSettings } from "@/utils/atoms/settings";
import { eventBus } from "@/utils/eventBus";
import type { HeaderSearchBar } from "./SearchScreen";
import { type SearchType, showSearchSort } from "./searchFilters";
import {
  LIBRARY_SORTS,
  type LibrarySort,
  SEERR_SORTS,
  type SeerrSort,
} from "./searchSort";
import { TVSearchPage } from "./TVSearchPage";
import { useDebouncedValue } from "./useDebouncedValue";
import {
  seerrTitleRoute,
  useTVLibrarySearch,
  useTVSeerrSearch,
} from "./useTVSearchResults";

export function TVSearchScreen() {
  const params = useLocalSearchParams();
  const router = useRouter();
  const { showItemActions } = useTVItemActionModal();
  const { showOptions } = useTVOptionModal();
  const segments = useSegments();
  const from = (segments as string[])[2] || "(search)";

  const [user] = useAtom(userAtom);

  const { t } = useTranslation();

  const { q } = params as { q: string };

  const [searchType, setSearchType] = useState<SearchType>("Library");
  const [search, setSearch] = useState<string>("");
  const debouncedSearch = useDebouncedValue(search, TV_SEARCH_DEBOUNCE_MS);

  const [api] = useAtom(apiAtom);
  const serverVersion = useServerVersion();

  const { settings } = useSettings();
  const { seerrApi } = useSeerr();
  const [seerrSort, setSeerrSort] = useState<SeerrSort>("Relevance");
  const [librarySort, setLibrarySort] = useState<LibrarySort>("Relevance");

  const searchEngine = useMemo(() => {
    return settings?.searchEngine || "Jellyfin";
  }, [settings]);

  useEffect(() => {
    if (q && q.length > 0) {
      setSearch(q);
    }
  }, [q]);

  // The TV header is hidden, but it still mounts the search bar it is handed.
  const searchBarRef = useRef<HeaderSearchBar>(null);
  const navigation = useNavigation();
  useLayoutEffect(() => {
    navigation.setOptions({
      headerSearchBarOptions: {
        ref: searchBarRef,
        placeholder: t("search.search"),
        onChangeText: (e: any) => {
          router.setParams({ q: "" });
          setSearch(e.nativeEvent.text);
        },
        hideWhenScrolling: false,
        autoFocus: false,
        // Android: readable on the dark header.
        textColor: "#fff",
        hintTextColor: "#fff",
        headerIconColor: "#fff",
      },
    });
  }, [navigation]);

  useEffect(() => {
    const unsubscribe = eventBus.on("searchTabPressed", () => {
      if (!searchBarRef.current) {
        return;
      }
      searchBarRef.current?.focus();
    });

    return () => {
      unsubscribe();
    };
  }, []);

  const { results, noResults, loading } = useTVLibrarySearch({
    api,
    userId: user?.Id,
    settings,
    searchEngine,
    serverVersion,
    query: debouncedSearch,
    enabled: searchType === "Library",
    librarySort,
  });

  const handleItemPress = useCallback(
    (item: BaseItemDto) => {
      const navigation = getItemNavigation(item, from);
      router.push(navigation as any);
    },
    [from, router],
  );

  const seerr = useTVSeerrSearch({
    seerrApi,
    query: debouncedSearch,
    enabled: searchType === "Discover",
    sort: seerrSort,
  });

  const handleSeerrMoviePress = useCallback(
    (item: MovieResult) => {
      router.push(
        seerrTitleRoute(
          seerrApi,
          item,
          item.title,
          item.releaseDate,
          MediaType.MOVIE,
        ),
      );
    },
    [router, seerrApi],
  );

  const handleSeerrTvPress = useCallback(
    (item: TvResult) => {
      router.push(
        seerrTitleRoute(
          seerrApi,
          item,
          item.name,
          item.firstAirDate,
          MediaType.TV,
        ),
      );
    },
    [router, seerrApi],
  );

  const handleSeerrPersonPress = useCallback(
    (item: PersonResult) => {
      router.push(`/(auth)/seerr/person/${item.id}` as any);
    },
    [router],
  );

  const sortLabel = (sort: SeerrSort | LibrarySort) => t(`search.sort.${sort}`);
  const openSort = <T extends SeerrSort | LibrarySort>(
    sorts: readonly T[],
    current: T,
    onSelect: (sort: T) => void,
  ) =>
    showOptions({
      title: t("library.filters.sort_by"),
      options: sorts.map((value) => ({
        label: sortLabel(value),
        value,
        selected: value === current,
      })),
      onSelect,
    });
  const discover = searchType === "Discover";
  const sort = showSearchSort(debouncedSearch)
    ? {
        label: sortLabel(discover ? seerrSort : librarySort),
        onPress: () =>
          discover
            ? openSort(SEERR_SORTS, seerrSort, setSeerrSort)
            : openSort(LIBRARY_SORTS, librarySort, setLibrarySort),
      }
    : undefined;

  return (
    <TVSearchPage
      search={search}
      setSearch={setSearch}
      debouncedSearch={debouncedSearch}
      {...results}
      loading={loading}
      noResults={noResults}
      onItemPress={handleItemPress}
      onItemLongPress={showItemActions}
      searchType={searchType}
      setSearchType={setSearchType}
      showDiscover={!!seerrApi}
      sort={sort}
      seerrMovies={seerr.movies}
      seerrTv={seerr.tv}
      seerrPersons={seerr.persons}
      seerrLoading={seerr.loading}
      seerrNoResults={seerr.noResults}
      onSeerrMoviePress={handleSeerrMoviePress}
      onSeerrTvPress={handleSeerrTvPress}
      onSeerrPersonPress={handleSeerrPersonPress}
      discoverSliders={seerr.discoverSliders}
    />
  );
}
