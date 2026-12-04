import { useQuery } from "@tanstack/react-query";
import { manhwaQueryKeys } from "@/features/manhwa/api/queryKeys";
import {
  manhwaRetryDelay,
  retryManhwaQuery,
  useManhwaContext,
} from "@/features/manhwa/library/queries";
import type { ManhwaTransport } from "@/features/manhwa/session/transport";
import type { ManhwaSource } from "@/features/manhwa/source/types";

/**
 * A chapter's image list changes only when the chapter does (an image then
 * answers 404, and the list is asked again).
 */
const PAGES_STALE_MS = 10 * 60_000;

export interface ChapterPagesContext {
  session: ManhwaTransport | null;
  source: ManhwaSource | undefined;
  server: string;
  userId: string;
}

/** The query of a chapter's image list, for the reader and its prefetch. */
export const chapterPagesQuery = (
  context: ChapterPagesContext,
  bookId: string,
) => ({
  queryKey: manhwaQueryKeys.pages(context.server, context.userId, bookId),
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    context.source!.fetchPages(context.session!, bookId, signal),
  retry: retryManhwaQuery,
  retryDelay: manhwaRetryDelay,
  staleTime: PAGES_STALE_MS,
});

export const useChapterPages = (bookId: string | undefined) => {
  const { session, source, server, userId, ready } = useManhwaContext();
  return useQuery({
    ...chapterPagesQuery({ session, source, server, userId }, bookId ?? ""),
    enabled: ready && Boolean(bookId),
  });
};
