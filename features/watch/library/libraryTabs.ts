import type { LibraryApiGetItemsRequest } from "@jellyfin/sdk/lib/generated-client/api/library-api";
import type {
  BaseItemDto,
  BaseItemKind,
  MediaType,
} from "@jellyfin/sdk/lib/generated-client/models";
import { ITEM_TYPE_BY_COLLECTION } from "@/features/watch/library/libraryItemsQuery";
import { supportsLibraryCollectionsAndPlaylists } from "@/utils/jellyfin/serverVersion";

export type LibraryTab = "items" | "collections" | "playlists";

type Library = Pick<BaseItemDto, "Type" | "CollectionType">;

export const LIBRARY_TAB_LABEL_KEYS: Record<LibraryTab, string> = {
  items: "library.tabs.items",
  collections: "library.tabs.collections",
  playlists: "library.tabs.playlists",
};

// The counts sit under "library-items" on purpose, so a library change refreshes them with
// the grid; this marker tells them apart from the grid's pages.
export const LIBRARY_TAB_COUNT_KEY = "tab-count";

export const isLibraryTabCountQueryKey = (queryKey: readonly unknown[]) =>
  queryKey[2] === LIBRARY_TAB_COUNT_KEY;

// Which library type gets which tab follows jellyfin-web.
export const getLibraryContainerTabs = (
  library: Library,
  serverVersion?: string | null,
): LibraryTab[] => {
  if (!supportsLibraryCollectionsAndPlaylists(serverVersion)) return [];
  // TV also opens a playlist here by its id; a mixed library is a CollectionFolder without a type.
  if (library.Type !== "CollectionFolder") return [];

  switch (library.CollectionType ?? "unknown") {
    case "movies":
    case "tvshows":
    case "unknown":
      return ["collections", "playlists"];
    case "musicvideos":
      return ["playlists"];
    case "books":
      return ["collections"];
    default:
      return [];
  }
};

// A count that has not answered yet hides its tab, so a tab never shows up only to disappear.
export const getVisibleLibraryTabs = (
  containerTabs: LibraryTab[],
  counts: Partial<Record<LibraryTab, number>>,
): LibraryTab[] => [
  "items",
  ...containerTabs.filter((tab) => (counts[tab] ?? 0) > 0),
];

// The list and the count that decides whether a tab shows both use this, so they cannot disagree.
export const getLibraryTabQuery = (
  tab: LibraryTab,
  library: Library,
  isTV: boolean,
): { includeItemTypes?: BaseItemKind[]; mediaTypes?: MediaType[] } => {
  const itemType: BaseItemKind | undefined =
    tab === "collections"
      ? "BoxSet"
      : tab === "playlists"
        ? "Playlist"
        : library.CollectionType
          ? ITEM_TYPE_BY_COLLECTION[library.CollectionType]
          : undefined;

  return {
    includeItemTypes: itemType ? [itemType] : undefined,
    // TV has no music playback, so it only lists video playlists.
    ...(isTV && itemType === "Playlist"
      ? { mediaTypes: ["Video"] as MediaType[] }
      : {}),
  };
};

const FILTER_BAR_KEYS = [
  "sortBy",
  "sortOrder",
  "filters",
  "genres",
  "officialRatings",
  "tags",
  "years",
] as const satisfies readonly (keyof LibraryApiGetItemsRequest)[];

type FilterBarQuery = Pick<
  LibraryApiGetItemsRequest,
  (typeof FILTER_BAR_KEYS)[number]
>;

export const libraryTabUsesFilterBar = (tab: LibraryTab) => tab === "items";

// Taken from buildLibraryItemsQuery's request, so a new filter cannot be left behind. The bar's
// choices describe the library's own items, so on the other tabs none applies (a saved genre
// filter would open them empty).
export const getLibraryTabFilters = (
  tab: LibraryTab,
  filterBar: FilterBarQuery,
): FilterBarQuery =>
  libraryTabUsesFilterBar(tab)
    ? Object.fromEntries(FILTER_BAR_KEYS.map((key) => [key, filterBar[key]]))
    : { sortBy: ["SortName"], sortOrder: ["Ascending"] };
