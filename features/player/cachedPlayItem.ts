import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import type { QueryClient } from "@tanstack/react-query";

/** How old a page's copy of the item may be: useItemQuery's own staleTime. */
const FRESH_FOR_MS = 60 * 1000;

/**
 * The item the page the play came from already holds, for the player to start
 * from instead of asking the server for it again. That request ran before
 * PlaybackInfo, so it was one more round trip between the tap and the first
 * frame.
 *
 * Only a copy React Query would not refetch yet (fetched within useItemQuery's
 * staleTime and not invalidated), and only a full one: the player reads the
 * item's media sources, chapters and trickplay, which the page's light query
 * leaves out. Anything else, and the player fetches the item as before.
 */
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
