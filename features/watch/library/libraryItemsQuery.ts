import type { LibraryApiGetItemsRequest } from "@jellyfin/sdk/lib/generated-client/api/library-api";
import type {
  BaseItemDto,
  BaseItemKind,
  ItemFilter,
  ItemSortBy,
  SortOrder,
} from "@jellyfin/sdk/lib/generated-client/models";
import type { RawAxiosRequestConfig } from "axios";
import { PLAY_QUEUE_MAX_ITEMS } from "@/constants/Playback";
import { languageFilterRequestOptions } from "@/utils/jellyfin/languageFilters";
import { sortsSeriesDatePlayedQuickly } from "@/utils/jellyfin/serverVersion";

type CollectionType = BaseItemDto["CollectionType"];

export interface LibraryItemsFilter {
  userId?: string;
  libraryId: string;
  collectionType?: CollectionType;
  sortBy: ItemSortBy;
  sortOrder: SortOrder;
  filterBy: ItemFilter[];
  genres: string[];
  officialRatings: string[];
  years: string[];
  tags: string[];
  audioLanguages?: string[];
  subtitleLanguages?: string[];
  serverVersion?: string | null;
}

// A library's directory sometimes holds other kinds of item, which must not show.
export const ITEM_TYPE_BY_COLLECTION: Partial<
  Record<NonNullable<CollectionType>, BaseItemKind>
> = {
  movies: "Movie",
  tvshows: "Series",
  boxsets: "BoxSet",
  homevideos: "Video",
  musicvideos: "MusicVideo",
  playlists: "Playlist",
};

// The rating choices are asked for the same kinds, so they only offer ratings the grid can match.
export const getLibraryItemTypes = (
  collectionType: CollectionType | null | undefined,
): BaseItemKind[] | undefined => {
  const itemType = collectionType
    ? ITEM_TYPE_BY_COLLECTION[collectionType]
    : undefined;
  return itemType ? [itemType] : undefined;
};

// A show's own DatePlayed is never written (it lands on the episodes), so Shows sort by
// SeriesDatePlayed where the server answers it quickly (10.11 can take a minute).
export const serverSortBy = (
  sortBy: ItemSortBy,
  collectionType: CollectionType | null | undefined,
  serverVersion?: string | null,
): ItemSortBy =>
  collectionType === "tvshows" &&
  sortBy === "DatePlayed" &&
  sortsSeriesDatePlayedQuickly(serverVersion)
    ? "SeriesDatePlayed"
    : sortBy;

// The grid and the play queue both start from this, so Play All never queues what the filters hide.
export const buildLibraryItemsQuery = ({
  userId,
  libraryId,
  collectionType,
  sortBy,
  sortOrder,
  filterBy,
  genres,
  officialRatings,
  years,
  tags,
  serverVersion,
}: LibraryItemsFilter): LibraryApiGetItemsRequest => {
  return {
    userId,
    parentId: libraryId,
    sortBy: [
      serverSortBy(sortBy, collectionType, serverVersion),
      "SortName",
      "ProductionYear",
    ],
    sortOrder: [sortOrder],
    filters: filterBy,
    // true is needed for merged versions
    recursive: true,
    genres,
    officialRatings,
    tags,
    years: years.map((year) => Number.parseInt(year, 10)),
    includeItemTypes: getLibraryItemTypes(collectionType),
  };
};

// The languages go as getItems' second argument: the SDK has no request field for them.
export const libraryLanguageOptions = ({
  audioLanguages = [],
  subtitleLanguages = [],
}: LibraryItemsFilter): RawAxiosRequestConfig | undefined =>
  languageFilterRequestOptions({ audioLanguages, subtitleLanguages });

// Series, box sets and playlists are containers: the filters select the container, not
// its videos, so there is no list to queue. A mixed library queues only its videos.
export const isQueueableLibrary = (collectionType: CollectionType): boolean =>
  !collectionType ||
  collectionType === "movies" ||
  collectionType === "homevideos" ||
  collectionType === "musicvideos";

// Shuffle lets the server pick the order, so the cap samples the whole filtered library.
export const buildLibraryQueueQuery = (
  filter: LibraryItemsFilter,
  { shuffle }: { shuffle: boolean },
): LibraryApiGetItemsRequest => {
  const query = buildLibraryItemsQuery(filter);

  return {
    ...query,
    ...(shuffle ? { sortBy: ["Random"], sortOrder: undefined } : {}),
    filters: [...filter.filterBy, "IsNotFolder"],
    mediaTypes: ["Video"],
    // Grouped into collections, the answer would be box sets no player opens.
    collapseBoxSetItems: false,
    excludeLocationTypes: ["Virtual"],
    limit: PLAY_QUEUE_MAX_ITEMS,
    // The players pick the next item's tracks from its media sources.
    fields: ["MediaSources"],
    enableTotalRecordCount: false,
  };
};
