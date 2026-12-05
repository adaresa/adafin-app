// Every key starts with the root, so a session ending can drop them all, and
// carries server and user, so one account never sees another's cache.
import type { QueryClient, QueryKey } from "@tanstack/react-query";

const MANHWA_QUERY_ROOT = "adafin-manhwa";

export const manhwaQueryKeys = {
  library: (server: string, userId: string) =>
    [MANHWA_QUERY_ROOT, server, userId, "library"] as const,
  chapters: (server: string, userId: string, seriesId: string) =>
    [MANHWA_QUERY_ROOT, server, userId, "chapters", seriesId] as const,
  pages: (server: string, userId: string, bookId: string) =>
    [MANHWA_QUERY_ROOT, server, userId, "pages", bookId] as const,
  requests: (server: string, userId: string, ...parts: (string | number)[]) =>
    [MANHWA_QUERY_ROOT, server, userId, "requests", ...parts] as const,
};

export const isManhwaListKey = (key: QueryKey): boolean =>
  key[0] === MANHWA_QUERY_ROOT &&
  (key[3] === "library" || key[3] === "chapters");

/** No refetch: screens kept mounted in the tabs would each refetch at once. */
export const markManhwaListsStale = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({
    predicate: (query) => isManhwaListKey(query.queryKey),
    refetchType: "none",
  });
