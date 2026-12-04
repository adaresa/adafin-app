import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import type { QueryClient } from "@tanstack/react-query";

// useItemQuery's own staleTime.
const FRESH_FOR_MS = 60 * 1000;

// Saves a round trip before PlaybackInfo. Only a fresh, full copy: the page's
// light query leaves out media sources, chapters and trickplay.
export function cachedPlayItem(
  queryClient: QueryClient,
  itemId: string,
): BaseItemDto | undefined {
  for (const query of queryClient
    .getQueryCache()
    .findAll({ queryKey: ["item", itemId] })) {
    const data = query.state.data as BaseItemDto | null | undefined;
    if (
      data?.Id === itemId &&
      (data.MediaSources?.length ?? 0) > 0 &&
      !query.isStaleByTime(FRESH_FOR_MS)
    ) {
      return data;
    }
  }
  return undefined;
}
