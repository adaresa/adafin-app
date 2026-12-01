/**
 * React Query keys for manhwa data. Every key starts with the root, so a
 * session ending can drop them all, and carries the server and user, so one
 * account never sees another's progress from the cache.
 */
export const MANHWA_QUERY_ROOT = "adafin-manhwa";

export const manhwaQueryKeys = {
  library: (server: string, userId: string) =>
    [MANHWA_QUERY_ROOT, server, userId, "library"] as const,
  chapters: (server: string, userId: string, seriesId: string) =>
    [MANHWA_QUERY_ROOT, server, userId, "chapters", seriesId] as const,
  pages: (server: string, userId: string, bookId: string) =>
    [MANHWA_QUERY_ROOT, server, userId, "pages", bookId] as const,
};
