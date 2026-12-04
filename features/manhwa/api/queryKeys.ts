/**
 * React Query keys for manhwa data. Every key starts with the root, so a
 * session ending can drop them all, and carries the server and user, so one
 * account never sees another's progress from the cache.
 */
import type { QueryClient, QueryKey } from "@tanstack/react-query";

const MANHWA_QUERY_ROOT = "adafin-manhwa";

export const manhwaQueryKeys = {
  library: (server: string, userId: string) =>
    [MANHWA_QUERY_ROOT, server, userId, "library"] as const,
  chapters: (server: string, userId: string, seriesId: string) =>
    [MANHWA_QUERY_ROOT, server, userId, "chapters", seriesId] as const,
  pages: (server: string, userId: string, bookId: string) =>
    [MANHWA_QUERY_ROOT, server, userId, "pages", bookId] as const,
};

/** A library or a chapter list: what another device's reading changes. */
export const isManhwaListKey = (key: QueryKey): boolean =>
  key[0] === MANHWA_QUERY_ROOT &&
  (key[3] === "library" || key[3] === "chapters");

/**
 * Marks every library and chapter list stale without asking for any: the next
 * screen to show one asks again. Screens kept mounted in the tabs would each
 * refetch at once otherwise.
 */
export const markManhwaListsStale = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({
    predicate: (query) => isManhwaListKey(query.queryKey),
    refetchType: "none",
  });

/**
 * Drops every cached manhwa answer: the server moved to another manhwa API,
 * whose ids and lists are not the old one's.
 */
export const removeManhwaQueries = (queryClient: QueryClient) =>
  queryClient.removeQueries({
    predicate: (query) => query.queryKey[0] === MANHWA_QUERY_ROOT,
  });
