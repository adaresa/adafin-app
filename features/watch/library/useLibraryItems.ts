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

/** Items per request of the grid; more load as the list is scrolled. */
const PAGE_SIZE = 36;
/** How dim the list being left is while a letter jump lands. */
export const OUTGOING_LIST_OPACITY = 0.4;

/**
 * The library grid's items: the selection it is asked with, the alphabet
 * jump, and the pages loaded so far.
 */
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
  // The filter atoms are global, and the collection or playlist opened from a
  // tab rewrites them while this screen stays mounted underneath. So the query
  // runs on the selection this library holds for itself, and a tab that
  // ignores the filter bar leaves even that out: it would refetch what it
  // already has and lose its scroll position.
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

  // Identifies the result set on screen; the list is keyed by it, so a new
  // set starts at the top. Scrolling the old list up does not work on iOS:
  // offset 0 is behind the transparent header, and a fresh list has no inset.
  const filterSignature = [
    activeTab,
    ...filterKey.map((values) => values.join(",")),
  ].join("|");

  // A letter only applies while the tab and filters match the signature it
  // was picked under (utils/jellyfin/alphabetJump.test.ts).
  const canJumpToLetter =
    hasFilterBar &&
    sortBy[0] === SortByOption.SortName &&
    supportsNameBounds(serverVersion);
  // `serial` tells one jump from the next, the same letter again included,
  // so every jump starts the list over through its key.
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

  // The grid and the Play All / Shuffle queue are both built from this, so
  // they cannot drift apart. Null until the library has a selection of its own.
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

      // A collections or playlists tab swaps the filter bar's part, and the
      // item type, for its own.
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
        // Off the items tab the language filters apply as little as genres.
        hasFilterBar ? libraryLanguageOptions(libraryFilter) : undefined,
      );

      return response.data || null;
    },
    [api, library, libraryFilter, activeTab, hasFilterBar, jumpParams],
  );

  const { data, isFetching, fetchNextPage, hasNextPage, isLoading } =
    useInfiniteQuery({
      queryKey: [
        "library-items",
        libraryId,
        activeTab,
        ...filterKey,
        jumpParams,
        // Which sort key goes to the server can depend on its version.
        serverVersion,
      ],
      queryFn: fetchItems,
      // A jump keeps the list on screen until the new page lands: the loader
      // would unmount it, and on TV take the focus off the pressed letter.
      placeholderData: jumpLetter ? keepPreviousData : undefined,
      getNextPageParam: nextPageStart,
      initialPageParam: 0,
      enabled: !!api && !!userId && !!library && !!libraryFilter,
    });

  // With a letter chosen, a first fetch is a jump landing and the outgoing
  // list is dimmed. The tab counts share the key prefix and are no list.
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
    fetchNextPage,
    hasNextPage,
    isLoading,
    isJumpLanding,
    flatData,
  };
};
