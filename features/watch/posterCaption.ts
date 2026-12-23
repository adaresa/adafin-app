import {
  type BaseItemDto,
  CollectionType,
} from "@jellyfin/sdk/lib/generated-client/models";
import { yearSpan } from "@/features/detail/video/presentation";

/**
 * What a poster says under its title in a library of one kind: the year, since
 * "Movie" under every film says nothing. A mixed library keeps the kind.
 */
export const posterCaption = (
  item: BaseItemDto,
  collectionType: CollectionType | null | undefined,
): string | undefined =>
  collectionType === CollectionType.Movies ||
  collectionType === CollectionType.Tvshows
    ? yearSpan(item)
    : undefined;
