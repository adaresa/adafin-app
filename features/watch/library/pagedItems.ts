import type {
  BaseItemDto,
  BaseItemDtoQueryResult,
} from "@jellyfin/sdk/lib/generated-client/models";
import type { InfiniteData } from "@tanstack/react-query";

export const nextPageStart = (
  lastPage: BaseItemDtoQueryResult | null,
  pages: (BaseItemDtoQueryResult | null)[],
): number | undefined => {
  if (
    !lastPage?.Items ||
    !lastPage?.TotalRecordCount ||
    lastPage?.TotalRecordCount === 0
  )
    return undefined;

  const totalItems = lastPage.TotalRecordCount;
  const accumulatedItems = pages.reduce(
    (acc, curr) => acc + (curr?.Items?.length || 0),
    0,
  );

  if (accumulatedItems < totalItems) {
    return lastPage?.Items?.length * pages.length;
  }
  return undefined;
};

export const flattenPages = (
  data: InfiniteData<BaseItemDtoQueryResult | null> | undefined,
): BaseItemDto[] =>
  (data?.pages.flatMap((p) => p?.Items).filter(Boolean) as BaseItemDto[]) || [];
