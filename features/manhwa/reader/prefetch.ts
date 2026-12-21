import NetInfo from "@react-native-community/netinfo";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { Image as ExpoImage } from "expo-image";
import { useEffect } from "react";
import { useManhwaContext } from "@/features/manhwa/library/queries";
import { stripPlaceIn } from "@/features/manhwa/progress/stripPlaces";
import type { Limiter } from "@/features/manhwa/session/limiter";
import { manhwaLimiter } from "@/features/manhwa/session/state";
import type { ManhwaTransport } from "@/features/manhwa/session/transport";
import { perfRequest } from "@/utils/perf/trace";
import type { FetchToCache } from "./pageLoader";
import { positionOfPage, type ReaderPage } from "./pages";
import { type ChapterPagesContext, chapterPagesQuery } from "./queries";

/** Disk only: a prefetched page is not decoded until it is drawn. */
export const pageToDiskCache =
  (session: ManhwaTransport | null | undefined): FetchToCache =>
  async (url) => {
    const headers = session?.imageHeaders(url);
    if (!headers) return false;
    const done = perfRequest("page", url);
    const cached = await ExpoImage.prefetch(url, {
      cachePolicy: "disk",
      headers,
    }).catch(() => false);
    done(cached ? "cached" : "failed");
    return cached;
  };

export const prefetchAllowed = async (): Promise<boolean> => {
  const network = await NetInfo.fetch();
  const details = network.details as { isConnectionExpensive?: boolean } | null;
  return network.isConnected !== false && !details?.isConnectionExpensive;
};

/**
 * The chapter's image list, then the first image of `page`, at normal
 * priority so a page the reader shows still goes first. Never throws.
 */
export const prefetchChapterStart = async ({
  queryClient,
  context,
  bookId,
  page = 1,
  leftAt,
  fetchToCache,
  limiter = manhwaLimiter,
  signal,
}: {
  queryClient: QueryClient;
  context: ChapterPagesContext;
  bookId: string;
  page?: number;
  /** The tile the reader will open at, when this device knows it. */
  leftAt?: (pages: readonly ReaderPage[]) => number | undefined;
  fetchToCache: FetchToCache;
  limiter?: Limiter;
  signal?: AbortSignal;
}): Promise<void> => {
  const pages = await queryClient
    .fetchQuery(chapterPagesQuery(context, bookId))
    .catch(() => undefined);
  if (signal?.aborted || !pages || pages.length === 0 || !context.source) {
    return;
  }
  const position = leftAt?.(pages) ?? positionOfPage(pages, Math.max(page, 1));
  const entry = pages[position - 1];
  const { source } = context;
  await limiter
    .run(() => fetchToCache(source.pageUrl(bookId, entry)), {
      priority: "normal",
      signal,
    })
    .catch(() => undefined);
};

/** The series page's prefetch of what its Read button opens. */
export const usePrefetchChapterStart = (
  target: { bookId: string; page?: number } | undefined,
  enabled: boolean,
) => {
  const queryClient = useQueryClient();
  const { session, source, server, userId, ready } = useManhwaContext();
  const bookId = target?.bookId;
  const page = target?.page;

  useEffect(() => {
    if (!enabled || !ready || !session || !source || !bookId) return;
    const controller = new AbortController();
    void (async () => {
      if (!(await prefetchAllowed()) || controller.signal.aborted) return;
      await prefetchChapterStart({
        queryClient,
        context: { session, source, server, userId },
        bookId,
        page,
        leftAt: (pages) =>
          stripPlaceIn({ serverKey: server, userId }, bookId, pages)?.position,
        fetchToCache: pageToDiskCache(session),
        signal: controller.signal,
      });
    })();
    return () => controller.abort();
  }, [
    enabled,
    ready,
    session,
    source,
    server,
    userId,
    bookId,
    page,
    queryClient,
  ]);
};
