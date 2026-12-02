import { useQuery } from "@tanstack/react-query";
import { manhwaQueryKeys } from "@/features/manhwa/api/queryKeys";
import {
  manhwaRetryDelay,
  retryManhwaQuery,
  useManhwaContext,
} from "@/features/manhwa/library/queries";
import type { ManhwaSession } from "@/features/manhwa/session/ManhwaSession";
import { pagesUrl, parsePages } from "./pages";

/** A book's page list changes only when it is re-analysed (a 404 then). */
const PAGES_STALE_MS = 10 * 60_000;

/** The query of a chapter's page list, for the reader and its prefetch. */
export const chapterPagesQuery = (
  context: {
    session: ManhwaSession | null;
    komgaUrl: string;
    server: string;
    userId: string;
  },
  bookId: string,
) => ({
  queryKey: manhwaQueryKeys.pages(context.server, context.userId, bookId),
  queryFn: async ({ signal }: { signal: AbortSignal }) =>
    parsePages(
      await context.session!.requestJson(pagesUrl(context.komgaUrl, bookId), {
        signal,
      }),
    ),
  retry: retryManhwaQuery,
  retryDelay: manhwaRetryDelay,
  staleTime: PAGES_STALE_MS,
});

export const useChapterPages = (bookId: string | undefined) => {
  const { session, feature, server, userId, ready } = useManhwaContext();
  return useQuery({
    ...chapterPagesQuery(
      { session, komgaUrl: feature?.komgaUrl ?? "", server, userId },
      bookId ?? "",
    ),
    enabled: ready && Boolean(bookId),
  });
};
