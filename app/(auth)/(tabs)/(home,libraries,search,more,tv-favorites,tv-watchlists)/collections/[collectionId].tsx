import type {
  BaseItemDtoQueryResult,
  ItemSortBy,
} from "@jellyfin/sdk/lib/generated-client/models";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { FlashList } from "@shopify/flash-list";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import {
  useFocusEffect,
  useLocalSearchParams,
  useNavigation,
} from "expo-router";
import { useAtom, useSetAtom } from "jotai";
import type React from "react";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Platform, useWindowDimensions, View } from "react-native";
import { posterGridColumns } from "@/components/cards/posterGridColumns";
import { useCardGrid } from "@/components/cards/useCardGrid";
import { Text } from "@/components/common/Text";
import { ResetFiltersButton } from "@/components/filters/ResetFiltersButton";
import { Loader } from "@/components/Loader";
import {
  FilterChipBar,
  parentFilterChips,
  sortChip,
} from "@/features/watch/LibraryFilterChips";
import { serverSortBy } from "@/features/watch/library/libraryItemsQuery";
import {
  flattenPages,
  nextPageStart,
} from "@/features/watch/library/pagedItems";
import { resolveSortKey } from "@/features/watch/library/sortOption";
import { TVCollectionView } from "@/features/watch/TVCollectionView";
import { useServerVersion } from "@/hooks/useServerVersion";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import {
  audioLanguageFilterAtom,
  filterOwnerAtom,
  genreFilterAtom,
  officialRatingFilterAtom,
  SortByOption,
  SortOrderOption,
  sortByAtom,
  sortOptionsFor,
  sortOrderAtom,
  subtitleLanguageFilterAtom,
  tagsFilterAtom,
  yearFilterAtom,
} from "@/utils/atoms/filters";

const page: React.FC = () => {
  const searchParams = useLocalSearchParams();
  const { collectionId } = searchParams as { collectionId: string };

  const [api] = useAtom(apiAtom);
  const [user] = useAtom(userAtom);
  const serverVersion = useServerVersion();
  const navigation = useNavigation();
  const { width: windowWidth } = useWindowDimensions();

  const { t } = useTranslation();

  const [selectedGenres, setSelectedGenres] = useAtom(genreFilterAtom);
  const [selectedYears, setSelectedYears] = useAtom(yearFilterAtom);
  const [selectedTags, setSelectedTags] = useAtom(tagsFilterAtom);
  // Setter only: reading it would re-render this screen on every rating picked in a library.
  const setSelectedOfficialRatings = useSetAtom(officialRatingFilterAtom);
  const [, setSelectedAudioLanguages] = useAtom(audioLanguageFilterAtom);
  const [, setSelectedSubtitleLanguages] = useAtom(subtitleLanguageFilterAtom);
  const [sortBy, setSortBy] = useAtom(sortByAtom);
  const [sortOrder, setSortOrder] = useAtom(sortOrderAtom);
  const setFilterOwner = useSetAtom(filterOwnerAtom);

  const { data: collection, isLoading: isCollectionLoading } = useQuery({
    queryKey: ["collection", collectionId],
    queryFn: async () => {
      if (!api) return null;
      const response = await getLibraryApi(api).getItem({
        itemId: collectionId,
        userId: user?.Id,
      });
      const data = response.data;
      return data;
    },
    enabled: !!api && !!user?.Id && !!collectionId,
    staleTime: 60 * 1000,
  });

  // A sort key picked on another screen that is not in this list sorts as Name.
  const sortOptions = sortOptionsFor(collection?.CollectionType);
  const activeSortBy = resolveSortKey(sortBy[0], sortOptions);
  const activeSortByValues = useMemo(() => [activeSortBy], [activeSortBy]);

  // On focus, not mount: the atoms are global, and a library opened on top overwrites them.
  useFocusEffect(
    useCallback(() => {
      navigation.setOptions({ title: collection?.Name || "" });
      setSortOrder([SortOrderOption.Ascending]);
      // A collection opens on a clean slate, not the last library's selection.
      setSelectedGenres([]);
      setSelectedYears([]);
      setSelectedTags([]);
      // Not offered here, but the shared reset button counts them as active.
      setSelectedOfficialRatings([]);
      setSelectedAudioLanguages([]);
      setSelectedSubtitleLanguages([]);
      setFilterOwner(collectionId);

      if (!collection) return;

      const displayOrder = collection.DisplayOrder as ItemSortBy;
      const sortByOption = displayOrder
        ? SortByOption[displayOrder as keyof typeof SortByOption] ||
          SortByOption.PremiereDate
        : SortByOption.PremiereDate;

      setSortBy([sortByOption]);
    }, [
      navigation,
      collection,
      setSortOrder,
      setSortBy,
      setSelectedGenres,
      setSelectedYears,
      setSelectedTags,
      setSelectedOfficialRatings,
      setSelectedAudioLanguages,
      setSelectedSubtitleLanguages,
      setFilterOwner,
      collectionId,
    ]),
  );

  const nrOfCols = posterGridColumns(windowWidth);

  const fetchItems = useCallback(
    async ({
      pageParam,
    }: {
      pageParam: number;
    }): Promise<BaseItemDtoQueryResult | null> => {
      if (!api || !collection) return null;

      const response = await getLibraryApi(api).getItems({
        userId: user?.Id,
        parentId: collectionId,
        limit: Platform.isTV ? 36 : 18,
        startIndex: pageParam,
        sortBy: [
          serverSortBy(activeSortBy, collection.CollectionType, serverVersion),
        ],
        sortOrder: [sortOrder[0]],
        fields: [
          "ItemCounts",
          "PrimaryImageAspectRatio",
          "CanDelete",
          "MediaSourceCount",
        ],
        // Recursive for merged versions; a box set lists its own children.
        recursive: collection.Type !== "BoxSet",
        genres: selectedGenres,
        tags: selectedTags,
        years: selectedYears.map((year) => Number.parseInt(year, 10)),
        includeItemTypes: ["Movie", "Series", "Season"],
      });

      return response.data || null;
    },
    [
      api,
      user?.Id,
      collection,
      collectionId,
      selectedGenres,
      selectedYears,
      selectedTags,
      activeSortBy,
      sortOrder,
      serverVersion,
    ],
  );

  const { data, fetchNextPage, hasNextPage, isFetching, isLoading } =
    useInfiniteQuery({
      queryKey: [
        "collection-items",
        collectionId,
        selectedGenres,
        selectedYears,
        selectedTags,
        activeSortBy,
        sortOrder,
        serverVersion,
      ],
      queryFn: fetchItems,
      getNextPageParam: nextPageStart,
      initialPageParam: 0,
      enabled: !!api && !!user?.Id && !!collection,
    });

  const flatData = useMemo(() => flattenPages(data), [data]);

  const grid = useCardGrid({
    items: flatData,
    columns: nrOfCols,
    enableActionSheet: true,
  });

  const ListHeaderComponent = useCallback(
    () => (
      <FilterChipBar
        extraData={[
          selectedGenres,
          selectedYears,
          selectedTags,
          sortBy,
          sortOrder,
        ]}
        items={[
          {
            key: "reset",
            component: <ResetFiltersButton libraryId={collectionId} />,
          },
          sortChip({
            sortOptions,
            sortBy: activeSortByValues,
            setSortBy,
            sortOrder,
            setSortOrder,
          }),
          ...parentFilterChips({
            id: collectionId,
            api,
            userId: user?.Id,
            t,
            genres: { values: selectedGenres, set: setSelectedGenres },
            years: { values: selectedYears, set: setSelectedYears },
            tags: { values: selectedTags, set: setSelectedTags },
          }),
        ]}
      />
    ),
    [
      collectionId,
      api,
      user?.Id,
      selectedGenres,
      setSelectedGenres,
      selectedYears,
      setSelectedYears,
      selectedTags,
      setSelectedTags,
      sortBy,
      setSortBy,
      sortOptions,
      activeSortByValues,
      sortOrder,
      setSortOrder,
    ],
  );

  // On TV the head stays while the list loads: remounted, it would lose the focus.
  if (isCollectionLoading || (isLoading && !Platform.isTV)) {
    return (
      <View className='w-full h-full flex items-center justify-center'>
        <Loader />
      </View>
    );
  }

  if (!collection) return null;

  if (Platform.isTV) {
    return (
      <TVCollectionView
        collectionId={collectionId}
        title={collection.Name ?? ""}
        items={flatData}
        total={data?.pages[0]?.TotalRecordCount ?? 0}
        isLoading={isLoading}
        isFetching={isFetching}
        hasNextPage={hasNextPage}
        fetchNextPage={fetchNextPage}
        genres={{ picked: selectedGenres, set: setSelectedGenres }}
        years={{ picked: selectedYears, set: setSelectedYears }}
        tags={{ picked: selectedTags, set: setSelectedTags }}
        sortOptions={sortOptions}
        sortBy={activeSortBy}
        setSortBy={setSortBy}
        sortOrder={sortOrder[0]}
        setSortOrder={setSortOrder}
      />
    );
  }

  return (
    <>
      <FlashList
        ListEmptyComponent={
          <View className='flex flex-col items-center justify-center h-full'>
            <Text className='font-bold text-xl text-neutral-500'>
              {t("search.no_results")}
            </Text>
          </View>
        }
        extraData={[
          selectedGenres,
          selectedYears,
          selectedTags,
          sortBy,
          sortOrder,
        ]}
        contentInsetAdjustmentBehavior='automatic'
        data={grid.data}
        renderItem={grid.renderItem}
        keyExtractor={grid.keyExtractor}
        numColumns={nrOfCols}
        onEndReached={() => {
          if (hasNextPage) {
            fetchNextPage();
          }
        }}
        onEndReachedThreshold={0.5}
        ListHeaderComponent={ListHeaderComponent}
        contentContainerStyle={{ paddingBottom: 24 }}
        ItemSeparatorComponent={() => <View style={{ height: grid.rowGap }} />}
      />
      {grid.actionSheet}
    </>
  );
};

export default page;
