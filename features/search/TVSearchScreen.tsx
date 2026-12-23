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
import { canRequestAnything } from "@/features/seerr/requests";
import type { PersonResult } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import useRouter from "@/hooks/useAppRouter";
import { useServerVersion } from "@/hooks/useServerVersion";
import { useTVItemActionModal } from "@/hooks/useTVItemActionModal";
import { useTVOptionModal } from "@/hooks/useTVOptionModal";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { useSettings } from "@/utils/atoms/settings";
import { eventBus } from "@/utils/eventBus";
import type { SeerrTitle } from "./model";
import type { HeaderSearchBar } from "./SearchScreen";
import { LIBRARY_SORTS, type LibrarySort } from "./searchSort";
import { TVSearchPage } from "./TVSearchPage";
import { useDebouncedValue } from "./useDebouncedValue";
import {
  seerrTitleRoute,
  useTVLibraryBrowse,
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

  const [search, setSearch] = useState<string>("");
  const debouncedSearch = useDebouncedValue(search, TV_SEARCH_DEBOUNCE_MS);

  const [api] = useAtom(apiAtom);
  const serverVersion = useServerVersion();

  const { settings } = useSettings();
  const { seerrApi: client, seerrUser } = useSeerr();
  const seerrApi =
    seerrUser && canRequestAnything(seerrUser.permissions) ? client : undefined;
  const [sort, setSort] = useState<LibrarySort>("Relevance");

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
    librarySort: sort,
  });

  const handleItemPress = useCallback(
    (item: BaseItemDto) => {
      const navigation = getItemNavigation(item, from);
      router.push(navigation as any);
    },
    [from, router],
  );

  const browse = useTVLibraryBrowse(
    api,
    user?.Id,
    !seerrApi && !debouncedSearch,
  );
  const libraryIds = useMemo(
    () =>
      new Set(
        [...(results.movies ?? []), ...(results.series ?? [])].map(
          ({ Id }) => Id ?? "",
        ),
      ),
    [results.movies, results.series],
  );
  const seerr = useTVSeerrSearch({
    seerrApi,
    query: debouncedSearch,
    libraryIds,
    sort,
  });

  const openRequestable = useCallback(
    (item: SeerrTitle) => router.push(seerrTitleRoute(seerrApi, item)),
    [router, seerrApi],
  );

  const handleSeerrPersonPress = useCallback(
    (item: PersonResult) => {
      router.push(`/(auth)/seerr/person/${item.id}` as any);
    },
    [router],
  );

  const sortLabel = (value: LibrarySort) => t(`search.sort.${value}`);
  const openSort = () =>
    showOptions({
      title: t("library.filters.sort_by"),
      options: LIBRARY_SORTS.map((value) => ({
        label: sortLabel(value),
        value,
        selected: value === sort,
      })),
      onSelect: setSort,
    });

  return (
    <TVSearchPage
      search={search}
      setSearch={setSearch}
      debouncedSearch={debouncedSearch}
      {...(debouncedSearch
        ? results
        : { movies: browse.movies, series: browse.series })}
      loading={loading}
      noResults={noResults}
      onItemPress={handleItemPress}
      onItemLongPress={showItemActions}
      sort={
        debouncedSearch
          ? { label: sortLabel(sort), onPress: openSort }
          : undefined
      }
      canRequest={!!seerrApi}
      requestable={seerr.titles}
      seerrPersons={seerr.persons}
      seerrLoading={seerr.loading}
      onRequestablePress={openRequestable}
      onSeerrPersonPress={handleSeerrPersonPress}
      discoverSliders={seerr.discoverSliders}
      browseLoading={seerr.discoverLoading || browse.loading}
    />
  );
}
