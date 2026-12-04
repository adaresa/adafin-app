import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { SortByOption, SortOrderOption } from "@/utils/atoms/filters";

// A Shows row lists series by their newest episode, so the library must sort by that date too.
export const recentlyAddedSeeAllParams = (
  collectionType: BaseItemDto["CollectionType"] | null | undefined,
): { sortBy: SortByOption; sortOrder: SortOrderOption } => ({
  sortBy:
    collectionType === "tvshows"
      ? SortByOption.DateLastContentAdded
      : SortByOption.DateCreated,
  sortOrder: SortOrderOption.Descending,
});
