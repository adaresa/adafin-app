import type { Api } from "@jellyfin/sdk";
import type {
  BaseItemDto,
  BaseItemDtoQueryResult,
  ItemFilter,
} from "@jellyfin/sdk/lib/generated-client/models";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import {
  keepPreviousData,
  useInfiniteQuery,
  useIsFetching,
} from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import { Platform } from "react-native";
import type { LibraryFilters } from "@/hooks/useLibraryFilters";
import { SortByOption, SortOrderOption } from "@/utils/atoms/filters";
import { alphabetJumpParams } from "@/utils/jellyfin/alphabetJump";
import { supportsNameBounds } from "@/utils/jellyfin/serverVersion";
import {
  buildLibraryItemsQuery,
  type LibraryItemsFilter,
  libraryLanguageOptions,
} from "./libraryItemsQuery";
import {
  getLibraryTabFilters,
  getLibraryTabQuery,
  isLibraryTabCountQueryKey,
  type LibraryTab,
} from "./libraryTabs";
import { flattenPages, nextPageStart } from "./pagedItems";

const PAGE_SIZE = 36;
export const OUTGOING_LIST_OPACITY = 0.4;

export const useLibraryItems = ({
  api,
  userId,
  libraryId,
  library,
  activeTab,
  hasFilterBar,
  ownFilters,
  sortBy,
  serverVersion,
}: {
  api: Api | null;
  userId: string | undefined;
  libraryId: string;
  library: BaseItemDto | null | undefined;
  activeTab: LibraryTab;
  hasFilterBar: boolean;
  ownFilters: LibraryFilters | null;
  sortBy: SortByOption[];
  serverVersion: string | null | undefined;
}) => {
  // The filter atoms are global, and a collection opened from a tab rewrites them under this
  // screen, so the query runs on this library's own selection, and a tab without the bar
  // leaves even that out (it would refetch and lose its scroll position).
  const filterKey =
    hasFilterBar && ownFilters
      ? [
          ownFilters.genres,
          ownFilters.officialRatings,
          ownFilters.years,
          ownFilters.tags,
          ownFilters.audioLanguages,
          ownFilters.subtitleLanguages,
          ownFilters.sortBy,
          ownFilters.sortOrder,
          ownFilters.filterBy,
        ]
      : [];

  // The list is keyed by this, so a new set starts at the top. Scrolling up fails on iOS:
  // offset 0 is behind the transparent header.
  const filterSignature = [
    activeTab,
    ...filterKey.map((values) => values.join(",")),
  ].join("|");

  const canJumpToLetter =
    hasFilterBar &&
    sortBy[0] === SortByOption.SortName &&
    supportsNameBounds(serverVersion);
  // `serial` makes every jump, the same letter again included, restart the list through its key.
  const [jump, setJump] = useState<{
    letter: string;
    scope: string;
    serial: number;
  } | null>(null);
  const jumpLetter = jump?.scope === filterSignature ? jump.letter : null;
  const jumpTo = useCallback(
    (letter: string) =>
      setJump((previous) => ({
        letter,
        scope: filterSignature,
        serial: (previous?.serial ?? 0) + 1,
      })),
    [filterSignature],
  );
  const jumpParams = useMemo(
    () =>
      alphabetJumpParams(
        jumpLetter,
        ownFilters?.sortOrder[0] === SortOrderOption.Descending,
      ),
    [jumpLetter, ownFilters?.sortOrder],
  );

  // The grid and the Play All queue both build from this, so they cannot drift apart.
  const libraryFilter = useMemo(
    (): LibraryItemsFilter | null =>
      ownFilters && {
        userId,
        libraryId,
        collectionType: library?.CollectionType,
        sortBy: ownFilters.sortBy[0],
        sortOrder: ownFilters.sortOrder[0],
        filterBy: ownFilters.filterBy as ItemFilter[],
        genres: ownFilters.genres,
        officialRatings: ownFilters.officialRatings,
        years: ownFilters.years,
        tags: ownFilters.tags,
        audioLanguages: ownFilters.audioLanguages,
        subtitleLanguages: ownFilters.subtitleLanguages,
        serverVersion,
      },
    [userId, libraryId, library?.CollectionType, ownFilters, serverVersion],
  );

  const fetchItems = useCallback(
    async ({
      pageParam,
    }: {
      pageParam: number;
    }): Promise<BaseItemDtoQueryResult | null> => {
      if (!api || !library || !libraryFilter) return null;

      const itemsQuery = buildLibraryItemsQuery(libraryFilter);
      const response = await getLibraryApi(api).getItems(
        {
          userId: itemsQuery.userId,
          parentId: itemsQuery.parentId,
          recursive: itemsQuery.recursive,
          ...getLibraryTabFilters(activeTab, itemsQuery),
          ...getLibraryTabQuery(activeTab, library, Platform.isTV),
          ...jumpParams,
          limit: PAGE_SIZE,
          startIndex: pageParam,
          enableImageTypes: ["Primary", "Backdrop", "Banner", "Thumb"],
          imageTypeLimit: 1,
          fields: ["PrimaryImageAspectRatio", "SortName"],
        },
        hasFilterBar ? libraryLanguageOptions(libraryFilter) : undefined,
      );

      return response.data || null;
    },
    [api, library, libraryFilter, activeTab, hasFilterBar, jumpParams],
  );

  const {
    data,
    isFetching,
    isFetchNextPageError,
    fetchNextPage,
    hasNextPage,
    isLoading,
  } = useInfiniteQuery({
    queryKey: [
      "library-items",
      libraryId,
      activeTab,
      ...filterKey,
      jumpParams,
      serverVersion,
    ],
    queryFn: fetchItems,
    // The loader would unmount the list, and on TV take the focus off the pressed letter.
    placeholderData: jumpLetter ? keepPreviousData : undefined,
    getNextPageParam: nextPageStart,
    initialPageParam: 0,
    enabled: !!api && !!userId && !!library && !!libraryFilter,
  });

  // The tab counts share the key prefix and are no list.
  const isFirstFetch =
    useIsFetching({
      queryKey: ["library-items", libraryId],
      predicate: (query) =>
        query.state.data === undefined &&
        !isLibraryTabCountQueryKey(query.queryKey),
    }) > 0;
  const isJumpLanding = jumpLetter !== null && isFirstFetch;

  const flatData = useMemo(() => flattenPages(data), [data]);

  return {
    filterSignature,
    canJumpToLetter,
    jump,
    jumpLetter,
    jumpTo,
    libraryFilter,
    isFetching,
    pageFailed: isFetchNextPageError,
    fetchNextPage,
    hasNextPage,
    isLoading,
    isJumpLanding,
    flatData,
  };
};
