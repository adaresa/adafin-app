import type { ItemFilter } from "@jellyfin/sdk/lib/generated-client/models";
import { getFilterApi, getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  FlatList,
  type ListRenderItem,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { FilterSheetContent } from "@/components/filters/FilterSheetContent";
import { WATCH_GRID_PAGE_SIZE } from "@/constants/Watch";
import { tide } from "@/design/colors";
import { Chip } from "@/design/components/Chip";
import { EmptyState } from "@/design/components/EmptyState";
import { Entrance, useFirstLoad } from "@/design/components/Entrance";
import { PosterCard } from "@/design/components/PosterCard";
import { TideText } from "@/design/components/TideText";
import { entrance } from "@/design/motion";
import { layout } from "@/design/space";
import { useGridLayout } from "@/design/useGrid";
import { buildLibraryItemsQuery } from "@/features/watch/library/libraryItemsQuery";
import { useServerVersion } from "@/hooks/useServerVersion";
import { PullRefreshControl } from "@/modules/pull-refresh";
import { useDownload } from "@/providers/DownloadProvider";
import { useGlobalModal } from "@/providers/GlobalModalProvider";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import {
  type FilterByOption,
  type SortByOption,
  SortOrderOption,
  sortOptionsFor,
  useFilterOptions,
} from "@/utils/atoms/filters";
import { fromJellyfin } from "@/utils/media/fromJellyfin";
import { storage } from "@/utils/mmkv";
import {
  DEFAULT_GRID_PREFS,
  type GridPrefs,
  isFiltered,
  readGridPrefs,
  writeGridPrefs,
} from "./gridPrefs";
import { SHELF_TYPES, type ShelfLibrary } from "./useWatchData";

export interface WatchGridProps {
  library: ShelfLibrary;
  bottomInset: number;
}

export function WatchGrid({ library, bottomInset }: WatchGridProps) {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const userId = useAtomValue(userAtom)?.Id ?? undefined;
  const server = api?.basePath;
  const serverVersion = useServerVersion();
  const { showModal, hideModal } = useGlobalModal();
  const { downloadedItems } = useDownload();
  const generalFilters = useFilterOptions();
  const grid = useGridLayout();
  const parentId = library.Id ?? "";
  const collectionType = library.CollectionType;
  const itemType = SHELF_TYPES[collectionType];
  const [prefs, setPrefs] = useState<GridPrefs>(() =>
    readGridPrefs(storage, parentId),
  );

  const update = useCallback(
    (change: Partial<GridPrefs>) => {
      setPrefs((before) => {
        const next = { ...before, ...change };
        writeGridPrefs(storage, parentId, next);
        return next;
      });
    },
    [parentId],
  );
  const resetFilters = () =>
    update({
      filterBy: DEFAULT_GRID_PREFS.filterBy,
      genres: DEFAULT_GRID_PREFS.genres,
      years: DEFAULT_GRID_PREFS.years,
    });

  const sortOptions = sortOptionsFor(collectionType);

  const filterChoices = useQuery({
    queryKey: ["adafin-watch-filters", server, userId, parentId],
    enabled: Boolean(api && userId),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await getFilterApi(api!).getQueryFiltersLegacy({
        userId,
        parentId,
        includeItemTypes: [itemType],
      });
      return {
        genres: data.Genres ?? [],
        years: (data.Years ?? []).map(String).reverse(),
      };
    },
  });

  const items = useInfiniteQuery({
    queryKey: [
      "adafin-watch-grid",
      server,
      userId,
      parentId,
      prefs.sortBy,
      prefs.sortOrder,
      prefs.filterBy.join(","),
      prefs.genres.join(","),
      prefs.years.join(","),
      serverVersion ?? "",
    ],
    enabled: Boolean(api && userId),
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const query = buildLibraryItemsQuery({
        userId,
        libraryId: parentId,
        collectionType,
        sortBy: prefs.sortBy,
        sortOrder: prefs.sortOrder,
        filterBy: prefs.filterBy as ItemFilter[],
        genres: prefs.genres,
        officialRatings: [],
        years: prefs.years,
        tags: [],
        serverVersion,
      });
      const { data } = await getLibraryApi(api!).getItems({
        ...query,
        startIndex: pageParam,
        limit: WATCH_GRID_PAGE_SIZE,
        fields: ["PrimaryImageAspectRatio", "SortName"],
        imageTypeLimit: 1,
        enableImageTypes: ["Primary", "Backdrop", "Thumb"],
        enableUserData: true,
      });
      return { items: data.Items ?? [], total: data.TotalRecordCount ?? 0 };
    },
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.items.length, 0);
      return last.items.length > 0 && loaded < last.total ? loaded : undefined;
    },
  });

  const downloaded = useMemo(
    () => new Set(downloadedItems.map((entry) => entry.item.Id ?? "")),
    [downloadedItems],
  );
  const cards = useMemo(
    () =>
      (items.data?.pages ?? [])
        .flatMap((page) => page.items)
        .map((item) =>
          fromJellyfin(item, {
            api,
            t,
            downloaded: downloaded.has(item.Id ?? ""),
            posterWidth: grid.cellWidth,
          }),
        )
        .filter((card) => card !== undefined),
    [items.data, api, t, downloaded, grid.cellWidth],
  );
  const total = items.data?.pages[0]?.total;
  // Only the grid's first page arrives; a filter, a sort or the next page appears.
  const firstLoad = useFirstLoad(!items.isPending);

  const openSheet = <T,>(
    title: string,
    data: T[],
    values: T[],
    set: (values: T[]) => void,
    label: (value: T) => string,
    multiple = false,
  ) => {
    if (data.length === 0) return;
    showModal(
      <FilterSheetContent<T>
        title={title}
        data={data}
        initialValues={values}
        set={set}
        renderItemLabel={label}
        multiple={multiple}
        onClose={hideModal}
      />,
    );
  };

  const sortLabel =
    sortOptions.find((option) => option.key === prefs.sortBy)?.value ?? "";
  const filterLabel = (value: FilterByOption) =>
    generalFilters.find((option) => option.key === value)?.value ?? "";
  const filtered = isFiltered(prefs);

  const chips = (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chips}
    >
      <Chip
        label={sortLabel || t("library.filters.sort_by")}
        icon='list'
        selected={false}
        onPress={() =>
          openSheet<SortByOption>(
            t("library.filters.sort_by"),
            sortOptions.map((option) => option.key),
            [prefs.sortBy],
            (values) => values[0] && update({ sortBy: values[0] }),
            (value) =>
              sortOptions.find((option) => option.key === value)?.value ?? "",
          )
        }
      />
      <Chip
        label={
          prefs.sortOrder === SortOrderOption.Ascending
            ? t("library.filters.asc")
            : t("library.filters.desc")
        }
        accessibilityHint={t("library.filters.sort_order")}
        onPress={() =>
          update({
            sortOrder:
              prefs.sortOrder === SortOrderOption.Ascending
                ? SortOrderOption.Descending
                : SortOrderOption.Ascending,
          })
        }
      />
      <Chip
        label={
          prefs.filterBy[0]
            ? filterLabel(prefs.filterBy[0])
            : t("library.filters.filter_by")
        }
        selected={prefs.filterBy.length > 0}
        onPress={() =>
          openSheet<FilterByOption>(
            t("library.filters.filter_by"),
            generalFilters.map((option) => option.key),
            prefs.filterBy,
            (values) => update({ filterBy: values }),
            filterLabel,
          )
        }
      />
      {(filterChoices.data?.genres.length ?? 0) > 0 ? (
        <Chip
          label={
            prefs.genres.length > 0
              ? `${t("library.filters.genres")} · ${prefs.genres.length}`
              : t("library.filters.genres")
          }
          selected={prefs.genres.length > 0}
          onPress={() =>
            openSheet<string>(
              t("library.filters.genres"),
              filterChoices.data?.genres ?? [],
              prefs.genres,
              (values) => update({ genres: values }),
              (value) => value,
              true,
            )
          }
        />
      ) : null}
      {(filterChoices.data?.years.length ?? 0) > 0 ? (
        <Chip
          label={
            prefs.years.length > 0
              ? `${t("library.filters.years")} · ${prefs.years.length}`
              : t("library.filters.years")
          }
          selected={prefs.years.length > 0}
          onPress={() =>
            openSheet<string>(
              t("library.filters.years"),
              filterChoices.data?.years ?? [],
              prefs.years,
              (values) => update({ years: values }),
              (value) => value,
              true,
            )
          }
        />
      ) : null}
      {filtered ? (
        <Chip
          label={t("library.filters.reset")}
          icon='close'
          onPress={resetFilters}
        />
      ) : null}
    </ScrollView>
  );

  const renderItem = useCallback<
    ListRenderItem<NonNullable<(typeof cards)[number]>>
  >(
    ({ item }) => (
      <Entrance when={firstLoad} step={entrance.cardStep}>
        <PosterCard card={item} width={grid.cellWidth} />
      </Entrance>
    ),
    [grid.cellWidth, firstLoad],
  );

  return (
    <FlatList
      key={grid.columns}
      data={cards}
      numColumns={grid.columns}
      keyExtractor={(card) => card.id}
      renderItem={renderItem}
      contentInsetAdjustmentBehavior='automatic'
      ListHeaderComponent={
        <View>
          {chips}
          {total !== undefined ? (
            <TideText
              variant='eyebrow'
              color='text2'
              style={styles.count}
              accessibilityLiveRegion='polite'
            >
              {t("adafin.watch.titles_count", { count: total })}
            </TideText>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        items.isPending ? (
          <GridSkeleton columns={grid.columns} width={grid.cellWidth} />
        ) : (
          <EmptyState
            title={t("adafin.watch.grid_empty")}
            action={
              filtered
                ? {
                    label: t("library.filters.reset"),
                    onPress: resetFilters,
                  }
                : undefined
            }
          />
        )
      }
      columnWrapperStyle={styles.row}
      ItemSeparatorComponent={RowGap}
      contentContainerStyle={{ paddingBottom: bottomInset }}
      onEndReached={() => {
        if (items.hasNextPage && !items.isFetchingNextPage) {
          void items.fetchNextPage();
        }
      }}
      onEndReachedThreshold={1.5}
      initialNumToRender={grid.columns * 5}
      windowSize={9}
      refreshControl={
        <PullRefreshControl
          refreshing={items.isRefetching && !items.isFetchingNextPage}
          onRefresh={() => void items.refetch()}
          tintColor={tide.text}
          colors={[tide.text]}
        />
      }
    />
  );
}

function GridSkeleton({ columns, width }: { columns: number; width: number }) {
  return (
    <View
      style={styles.skeleton}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      {Array.from({ length: columns * 3 }, (_, index) => (
        <View
          key={index}
          style={[styles.block, { width, height: (width * 3) / 2 }]}
        />
      ))}
    </View>
  );
}

function RowGap() {
  return <View style={styles.rowGap} />;
}

const styles = StyleSheet.create({
  chips: {
    gap: layout.chipGap,
    paddingHorizontal: layout.screenMargin,
    paddingTop: 12,
  },
  count: {
    paddingHorizontal: layout.screenMargin,
    paddingTop: 16,
    paddingBottom: 12,
  },
  row: { gap: layout.cardGap, paddingHorizontal: layout.screenMargin },
  rowGap: { height: 18 },
  skeleton: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: layout.cardGap,
    paddingHorizontal: layout.screenMargin,
    paddingTop: 16,
  },
  block: { borderRadius: 9, backgroundColor: tide.surface },
});
