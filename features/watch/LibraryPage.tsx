import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { FlashList } from "@shopify/flash-list";
import { useQuery } from "@tanstack/react-query";
import {
  useFocusEffect,
  useLocalSearchParams,
  useNavigation,
} from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useAtom } from "jotai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { BackHandler, Platform, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { posterGridColumns } from "@/components/cards/posterGridColumns";
import { useCardGrid } from "@/components/cards/useCardGrid";
import { HeaderButton } from "@/components/common/HeaderButton";
import { Text } from "@/components/common/Text";
import { Loader } from "@/components/Loader";
import { useScaledTVPosterSizes } from "@/constants/TVPosterSizes";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { TAB_HEIGHT } from "@/constants/Values";
import useRouter from "@/hooks/useAppRouter";
import { useFilterReset } from "@/hooks/useFilterReset";
import { useLanguageFilters } from "@/hooks/useLanguageFilters";
import { useLibraryPlayQueue } from "@/hooks/useLibraryPlayQueue";
import { useLibraryTabs } from "@/hooks/useLibraryTabs";
import { useOfficialRatingOptions } from "@/hooks/useOfficialRatingOptions";
import { useOrientation } from "@/hooks/useOrientation";
import { useRefreshLibraryOnFocus } from "@/hooks/useRefreshLibraryOnFocus";
import { useServerVersion } from "@/hooks/useServerVersion";
import { useTVItemActionModal } from "@/hooks/useTVItemActionModal";
import { useTVLibrarySheet } from "@/hooks/useTVLibrarySheet";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { sortOptionsFor, useFilterOptions } from "@/utils/atoms/filters";
import { AlphabetRail } from "./AlphabetRail";
import { LibraryFilterBar } from "./LibraryFilterBar";
import { LIST_HEADER_GAP } from "./LibraryFilterChips";
import { LibraryPlayButtons } from "./LibraryPlayButtons";
import { LibraryTabs } from "./LibraryTabs";
import { useTVFilterValues } from "./library/filterValues";
import { isQueueableLibrary } from "./library/libraryItemsQuery";
import { libraryTabUsesFilterBar } from "./library/libraryTabs";
import { withSelectedRatings } from "./library/officialRatings";
import { useLanguageFilterEntries } from "./library/useLanguageFilterEntries";
import {
  useLibraryFilterAtoms,
  useLibraryFilterMemory,
} from "./library/useLibraryFilterState";
import {
  OUTGOING_LIST_OPACITY,
  useLibraryItems,
} from "./library/useLibraryItems";
import { useTVLibrarySheets } from "./library/useTVLibrarySheets";
import { renderTVLibraryItem, TVLibraryView } from "./TVLibraryView";

/** A library's grid, its tabs, filters, sort and letter jump. */
export const LibraryPage = () => {
  const searchParams = useLocalSearchParams() as {
    libraryId: string;
    sortBy?: string;
    sortOrder?: string;
    filterBy?: string;
    fromSeeAll?: string;
  };
  const { libraryId, fromSeeAll } = searchParams;

  const typography = useScaledTVTypography();
  const posterSizes = useScaledTVPosterSizes();
  const [api] = useAtom(apiAtom);
  const [user] = useAtom(userAtom);
  const { width: windowWidth } = useWindowDimensions();

  const filterAtoms = useLibraryFilterAtoms(libraryId);
  const {
    selectedGenres,
    selectedOfficialRatings,
    selectedYears,
    selectedTags,
    selectedAudioLanguages,
    selectedSubtitleLanguages,
    sortBy,
    filterBy,
    sortOrder,
    ownFilters,
  } = filterAtoms;

  const { orientation } = useOrientation();

  // Fallback for newly added content; the LibraryChanged socket event is the
  // primary path.
  useRefreshLibraryOnFocus();

  const { t } = useTranslation();
  const router = useRouter();
  const { openSheet } = useTVLibrarySheet();

  // Opened from Home's "See All", the libraries stack is just this screen, so
  // TV Back would exit to Home: it goes to the library list instead.
  useFocusEffect(
    useCallback(() => {
      if (!Platform.isTV || fromSeeAll !== "true") return;
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        router.replace("/(auth)/(tabs)/(libraries)");
        return true;
      });
      return () => sub.remove();
    }, [fromSeeAll, router]),
  );
  const { showItemActions } = useTVItemActionModal();

  const {
    genres: tvGenreOptions,
    years: tvYearOptions,
    tags: tvTagOptions,
  } = useTVFilterValues(api, user?.Id, libraryId);

  const {
    setSortBy,
    setSortOrder,
    setFilter,
    setGenres,
    setYears,
    setTags,
    setAudioLanguages,
    setSubtitleLanguages,
    setOfficialRatings,
  } = useLibraryFilterMemory(libraryId, searchParams, filterAtoms);

  // TV lays its grid out with flexWrap.
  const nrOfCols = useMemo(() => {
    if (Platform.isTV) return 1;
    return posterGridColumns(windowWidth);
  }, [windowWidth]);

  const { data: library, isLoading: isLibraryLoading } = useQuery({
    queryKey: ["library", libraryId],
    queryFn: async () => {
      if (!api) return null;
      const response = await getLibraryApi(api).getItem({
        itemId: libraryId,
        userId: user?.Id,
      });
      return response.data;
    },
    enabled: !!api && !!user?.Id && !!libraryId,
    staleTime: 60 * 1000,
  });

  // Collections and playlists that hold items of this library (Jellyfin 12).
  const { tabs, activeTab, setActiveTab } = useLibraryTabs(library);
  const hasTabs = tabs.length > 1;
  const hasFilterBar = libraryTabUsesFilterBar(activeTab);

  // Offered on Jellyfin 12+ and movie, show or mixed libraries. That gates
  // the buttons and Filters2, not what is sent: waiting for the version would
  // send a first, unfiltered request on a cold cache.
  const languageFilters = useLanguageFilters(library);
  const serverVersion = useServerVersion();

  // The TV sheet's ratings (the phone chip reads the same query itself). A
  // saved pick the server no longer lists stays, so it can be taken back.
  const officialRatingOptions = useOfficialRatingOptions(
    libraryId,
    library?.CollectionType,
    Platform.isTV && !!library,
  );
  const officialRatings = useMemo(
    () =>
      withSelectedRatings(officialRatingOptions ?? [], selectedOfficialRatings),
    [officialRatingOptions, selectedOfficialRatings],
  );

  // Only a TV library has episodes still to air.
  const showUpcoming = library?.CollectionType === "tvshows";
  const openUpcoming = useCallback(() => {
    router.push({
      pathname: "/(auth)/(tabs)/(libraries)/upcoming",
      params: { parentId: libraryId },
    } as any);
  }, [router, libraryId]);

  const sortOptions = sortOptionsFor(library?.CollectionType);

  const navigation = useNavigation();
  useEffect(() => {
    navigation.setOptions({
      title: library?.Name || "",
    });
  }, [library]);

  // A See-All detail deep-linked on top of the libraries index collapses the
  // stack to itself: the native bottom tab auto-pops [index, detail] back to
  // the index ~0.5 s after opening. Back is handled by the interceptor above.
  const didCollapseRef = useRef(false);
  useEffect(() => {
    if (!Platform.isTV || fromSeeAll !== "true" || didCollapseRef.current)
      return;
    const state = navigation.getState();
    if (state?.routes && state.routes.length > 1) {
      didCollapseRef.current = true;
      const top = state.routes[state.routes.length - 1];
      // Expo Router 58 resets to a complete state only: keep the stack's own.
      navigation.reset({
        ...state,
        index: 0,
        routes: [top],
      } as Parameters<typeof navigation.reset>[0]);
    }
  }, [navigation, fromSeeAll]);

  const {
    filterSignature,
    canJumpToLetter,
    jump,
    jumpLetter,
    jumpTo,
    libraryFilter,
    isFetching,
    fetchNextPage,
    hasNextPage,
    isLoading,
    isJumpLanding,
    flatData,
  } = useLibraryItems({
    api,
    userId: user?.Id,
    libraryId,
    library,
    activeTab,
    hasFilterBar,
    ownFilters,
    sortBy,
    serverVersion,
  });

  // Playlists listed under a library hold its videos, so they open as a grid
  // rather than on the music playlist screen, the way TV opens every playlist.
  const openPlaylistAsGrid = useCallback(
    (item: BaseItemDto) => {
      router.push({
        pathname: "/(auth)/(tabs)/(libraries)/[libraryId]",
        params: { libraryId: item.Id! },
      });
    },
    [router],
  );

  const grid = useCardGrid({
    items: flatData,
    columns: nrOfCols,
    enableActionSheet: true,
    onPressItem: activeTab === "playlists" ? openPlaylistAsGrid : undefined,
  });

  const renderTVItem = useCallback(
    (item: BaseItemDto) =>
      renderTVLibraryItem(item, {
        api,
        router,
        showItemActions,
        typography,
        posterSizes,
      }),
    [router, showItemActions, api, typography, posterSizes],
  );

  const generalFilters = useFilterOptions();
  const languageFilterEntries = useLanguageFilterEntries({
    languageFilters,
    selectedAudioLanguages,
    setAudioLanguages,
    selectedSubtitleLanguages,
    setSubtitleLanguages,
    t,
  });
  const FilterBar = useCallback(
    () => (
      <LibraryFilterBar
        libraryId={libraryId}
        api={api}
        userId={user?.Id}
        collectionType={library?.CollectionType}
        libraryLoaded={!!library}
        t={t}
        selectedGenres={selectedGenres}
        setGenres={setGenres}
        selectedYears={selectedYears}
        setYears={setYears}
        selectedTags={selectedTags}
        setTags={setTags}
        selectedOfficialRatings={selectedOfficialRatings}
        setOfficialRatings={setOfficialRatings}
        languageFilterEntries={languageFilterEntries}
        sortOptions={sortOptions}
        sortBy={sortBy}
        setSortBy={setSortBy}
        sortOrder={sortOrder}
        setSortOrder={setSortOrder}
        generalFilters={generalFilters}
        filterBy={filterBy}
        setFilter={setFilter}
      />
    ),
    [
      libraryId,
      api,
      user?.Id,
      selectedGenres,
      setGenres,
      selectedYears,
      setYears,
      selectedTags,
      setTags,
      library,
      selectedOfficialRatings,
      setOfficialRatings,
      languageFilterEntries,
      sortBy,
      setSortBy,
      sortOrder,
      setSortOrder,
      filterBy,
      setFilter,
      generalFilters,
      sortOptions,
      library?.CollectionType,
    ],
  );

  // Shared with the phone's ResetFiltersButton, so sort and order can't be
  // forgotten on one path.
  const { hasActiveFilters, resetAllFilters } = useFilterReset(libraryId);

  const { tvFilterGroups, tvFocusRequest, showTVSheet } = useTVLibrarySheets({
    t,
    tvGenreOptions,
    tvYearOptions,
    tvTagOptions,
    officialRatings,
    selectedGenres,
    selectedYears,
    selectedTags,
    selectedOfficialRatings,
    sortOptions,
    sortBy,
    sortOrder,
    filterBy,
    generalFilters,
    languageFilterEntries,
    setGenres,
    setYears,
    setTags,
    setOfficialRatings,
    setFilter,
    setSortBy,
    setSortOrder,
    hasActiveFilters,
    resetAllFilters,
    jumpLetter,
    jumpTo,
    openSheet,
  });

  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  // The tabs and the filter bar, which the letter rail has to start below.
  const [listHeaderHeight, setListHeaderHeight] = useState(0);

  // Play All and Shuffle (hooks/useLibraryPlayQueue.test.tsx). The queue is
  // the items tab's list: no player opens collections one after another.
  const { playAll, shuffle, isStarting } = useLibraryPlayQueue(libraryFilter);
  const canQueue =
    hasFilterBar && !!library && isQueueableLibrary(library.CollectionType);
  const isEmpty = flatData.length === 0;
  // The header's one right-hand slot. A show library gets Upcoming and is
  // never queueable. TV has no header: its buttons sit in the toolbar.
  useEffect(() => {
    if (Platform.isTV) return;
    navigation.setOptions({
      headerRight: showUpcoming
        ? () => (
            <HeaderButton variant='text' onPress={openUpcoming}>
              <Text>{t("upcoming.title")}</Text>
            </HeaderButton>
          )
        : canQueue
          ? () => (
              <LibraryPlayButtons
                onPlayAll={playAll}
                onShuffle={shuffle}
                disabled={isEmpty || isStarting}
              />
            )
          : undefined,
    });
  }, [
    navigation,
    showUpcoming,
    openUpcoming,
    t,
    canQueue,
    playAll,
    shuffle,
    isEmpty,
    isStarting,
  ]);

  // With tabs, and always on TV, the header stays mounted while the list
  // loads: remounting it would drop the TV focus of the tab or sheet button
  // just pressed. Without its filters the query has not started yet.
  if (
    isLibraryLoading ||
    !ownFilters ||
    (isLoading && !hasTabs && !Platform.isTV)
  )
    return (
      <View className='w-full h-full flex items-center justify-center'>
        <Loader />
      </View>
    );

  if (Platform.isTV) {
    return (
      <TVLibraryView
        title={library?.Name ?? ""}
        tabs={tabs}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        hasTabs={hasTabs}
        hasFilterBar={hasFilterBar}
        tvFilterGroups={tvFilterGroups}
        tvFocusRequest={tvFocusRequest}
        showTVSheet={showTVSheet}
        canQueue={canQueue}
        isEmpty={isEmpty}
        playAll={playAll}
        shuffle={shuffle}
        showUpcoming={showUpcoming}
        openUpcoming={openUpcoming}
        canJumpToLetter={canJumpToLetter}
        items={flatData}
        renderItem={renderTVItem}
        isLoading={isLoading}
        isFetching={isFetching}
        hasNextPage={hasNextPage}
        fetchNextPage={fetchNextPage}
        isJumpLanding={isJumpLanding}
      />
    );
  }

  return (
    <>
      <FlashList
        key={`${orientation}|${filterSignature}|${jump?.serial ?? 0}`}
        style={{ opacity: isJumpLanding ? OUTGOING_LIST_OPACITY : 1 }}
        ListEmptyComponent={
          <View className='flex flex-col items-center justify-center h-full'>
            {isLoading ? (
              <Loader />
            ) : (
              <Text className='font-bold text-xl text-neutral-500'>
                {t("library.no_results")}
              </Text>
            )}
          </View>
        }
        contentInsetAdjustmentBehavior='automatic'
        data={grid.data}
        renderItem={grid.renderItem}
        extraData={[orientation, nrOfCols]}
        keyExtractor={grid.keyExtractor}
        numColumns={nrOfCols}
        onEndReached={() => {
          if (hasNextPage) {
            fetchNextPage();
          }
        }}
        onEndReachedThreshold={1}
        ListHeaderComponent={
          <View
            onLayout={(event) =>
              setListHeaderHeight(event.nativeEvent.layout.height)
            }
          >
            {hasTabs && (
              <LibraryTabs
                tabs={tabs}
                activeTab={activeTab}
                onSelect={setActiveTab}
              />
            )}
            {hasFilterBar ? (
              <FilterBar />
            ) : (
              <View style={{ height: LIST_HEADER_GAP }} />
            )}
          </View>
        }
        contentContainerStyle={{
          paddingBottom: 24,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        }}
        ItemSeparatorComponent={() => <View style={{ height: grid.rowGap }} />}
      />
      {canJumpToLetter && (
        <AlphabetRail
          active={jumpLetter}
          onSelect={jumpTo}
          // Only iOS draws its bars (transparent header, floating tab bar)
          // over the list; on Android the screen ends where they begin.
          style={{
            top: Platform.OS === "ios" ? headerHeight : 0,
            bottom: Platform.OS === "ios" ? TAB_HEIGHT + insets.bottom : 0,
            right: insets.right,
          }}
          clearTop={listHeaderHeight}
        />
      )}
      {grid.actionSheet}
    </>
  );
};
