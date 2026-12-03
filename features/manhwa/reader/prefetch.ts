import NetInfo from "@react-native-community/netinfo";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { Image as ExpoImage } from "expo-image";
import { useEffect } from "react";
import { useManhwaContext } from "@/features/manhwa/library/queries";
import type { Limiter } from "@/features/manhwa/session/limiter";
import type { ManhwaSession } from "@/features/manhwa/session/ManhwaSession";
import { manhwaLimiter } from "@/features/manhwa/session/state";
import { perfRequest } from "@/utils/perf/trace";
import type { FetchToCache } from "./pageLoader";
import { pageUrl } from "./pages";
import { chapterPagesQuery } from "./queries";

/**
 * Fetches a page image into the disk cache with the reading session's
 * headers; false without a session or when the fetch failed. The reader's
 * pages and the prefetches before it all go this way.
 */
export const pageToDiskCache =
  (session: ManhwaSession | null | undefined): FetchToCache =>
  async (url) => {
    const headers = session?.imageHeaders(url);
    if (!headers) return false;
    // Disk only: a prefetched page is not decoded until it is drawn.
    const done = perfRequest("page", url);
    const cached = await ExpoImage.prefetch(url, {
      cachePolicy: "disk",
      headers,
    }).catch(() => false);
    done(cached ? "cached" : "failed");
    return cached;
  };

/** A connection worth a prefetch: up, and not metered. */
export const prefetchAllowed = async (): Promise<boolean> => {
  const network = await NetInfo.fetch();
  const details = network.details as { isConnectionExpensive?: boolean } | null;
  return network.isConnected !== false && !details?.isConnectionExpensive;
};

/**
 * Loads what a chapter opens on before it is opened: its page list, then the
 * page it opens at, into the disk cache through the shared request budget at
 * normal priority, so a page the reader already shows still goes first.
 * Never throws; an abort drops the image while it still waits for a slot.
 */
export const prefetchChapterStart = async ({
  queryClient,
  context,
  bookId,
  page = 1,
  fetchToCache,
  limiter = manhwaLimiter,
  signal,
}: {
  queryClient: QueryClient;
  context: Parameters<typeof chapterPagesQuery>[0];
  bookId: string;
  page?: number;
  fetchToCache: FetchToCache;
  limiter?: Limiter;
  signal?: AbortSignal;
}): Promise<void> => {
  const pages = await queryClient
    .fetchQuery(chapterPagesQuery(context, bookId))
    .catch(() => undefined);
  if (signal?.aborted || !pages || pages.length === 0) return;
  const entry = pages[Math.min(Math.max(page, 1), pages.length) - 1];
  await limiter
    .run(() => fetchToCache(pageUrl(context.komgaUrl, bookId, entry.number)), {
      priority: "normal",
      signal,
    })
    .catch(() => undefined);
};

/**
 * The series page's prefetch of what its Read button opens, while the
 * connection is cheap. A downloaded chapter, or a page offline, passes
 * nothing. Leaving the page drops the image if it still waits for a slot.
 */
export const usePrefetchChapterStart = (
  target: { bookId: string; page?: number } | undefined,
  enabled: boolean,
) => {
  const queryClient = useQueryClient();
  const { session, feature, server, userId, ready } = useManhwaContext();
  const komgaUrl = feature?.komgaUrl;
  const bookId = target?.bookId;
  const page = target?.page;

  useEffect(() => {
    if (!enabled || !ready || !session || !komgaUrl || !bookId) return;
    const controller = new AbortController();
    void (async () => {
      if (!(await prefetchAllowed()) || controller.signal.aborted) return;
      await prefetchChapterStart({
        queryClient,
        context: { session, komgaUrl, server, userId },
        bookId,
        page,
        fetchToCache: pageToDiskCache(session),
        signal: controller.signal,
      });
    })();
    return () => controller.abort();
  }, [
    enabled,
    ready,
    session,
    komgaUrl,
    server,
    userId,
    bookId,
    page,
    queryClient,
  ]);
};
