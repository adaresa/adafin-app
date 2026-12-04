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
  SeerrSearchSort,
  type SortOrder,
} from "./searchSort";
import { TVSearchPage } from "./TVSearchPage";
import { useDebouncedValue } from "./useDebouncedValue";
import {
  seerrTitleRoute,
  useTVLibrarySearch,
  useTVSeerrSearch,
} from "./useTVSearchResults";

/**
 * The TV's Search: the library's results by section, and Seerr's Discover.
 * The phone's is SearchScreen. The TV's studio section is covered by
 * TVSearchPage.test.tsx.
 */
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
  const [seerrOrderBy, setSeerrOrderBy] = useState<SeerrSearchSort>(
    SeerrSearchSort[SeerrSearchSort.DEFAULT] as unknown as SeerrSearchSort,
  );
  const [seerrSortOrder, setSeerrSortOrder] = useState<SortOrder>("desc");
  // Relevance is the order the search engine answered with. Ascending, as
  // the library pages start.
  const [librarySort, setLibrarySort] = useState<LibrarySort>("Relevance");
  const [librarySortOrder, setLibrarySortOrder] = useState<SortOrder>("asc");

  const searchEngine = useMemo(() => {
    return settings?.searchEngine || "Jellyfin";
  }, [settings]);

  useEffect(() => {
    if (q && q.length > 0) {
      setSearch(q);
    }
  }, [q]);

  // The stack's header is hidden on TV, but it still mounts the search bar
  // it is handed, so the bar and the tab press keep working as they did.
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
        // Android: the typed text, placeholder and icon, readable on the
        // dark header.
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
    librarySortOrder,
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
    seerrOrderBy,
    seerrSortOrder,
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

  // The sort of the tab on screen: Seerr's for Discover, the Library's
  // otherwise. Relevance has no order to pick.
  const seerrSorts = useMemo(
    () =>
      Object.keys(SeerrSearchSort)
        .filter((v) => Number.isNaN(Number(v)))
        .map((value) => ({
          value,
          label: t(`home.settings.plugins.seerr.order_by.${value}`),
        })),
    [t],
  );
  const librarySorts = useMemo(
    () =>
      LIBRARY_SORTS.map((value) => ({
        value: value as string,
        label: t(`search.library_sort.${value}`),
      })),
    [t],
  );
  const sortMenu =
    searchType === "Discover"
      ? {
          sorts: seerrSorts,
          sort: seerrOrderBy as unknown as string,
          onSort: (value: string) =>
            setSeerrOrderBy(value as unknown as SeerrSearchSort),
          order: seerrSortOrder as SortOrder | undefined,
          onOrder: setSeerrSortOrder,
        }
      : {
          sorts: librarySorts,
          sort: librarySort as string,
          onSort: (value: string) => setLibrarySort(value as LibrarySort),
          order: librarySort === "Relevance" ? undefined : librarySortOrder,
          onOrder: setLibrarySortOrder,
        };

  // As on the TV library page: a sheet for the sort, one for the order.
  const tvSortButtons = showSearchSort(debouncedSearch)
    ? {
        sortValue:
          sortMenu.sorts.find((s) => s.value === sortMenu.sort)?.label ?? "",
        onSortPress: () =>
          showOptions({
            title: t("library.filters.sort_by"),
            options: sortMenu.sorts.map((s) => ({
              label: s.label,
              value: s.value,
              selected: s.value === sortMenu.sort,
            })),
            onSelect: sortMenu.onSort,
          }),
        orderValue: sortMenu.order
          ? t(`library.filters.${sortMenu.order}`)
          : undefined,
        onOrderPress: () =>
          showOptions({
            title: t("library.filters.sort_order"),
            options: (["asc", "desc"] as const).map((order) => ({
              label: t(`library.filters.${order}`),
              value: order,
              selected: order === sortMenu.order,
            })),
            onSelect: sortMenu.onOrder,
          }),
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
      sortButtons={tvSortButtons}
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
