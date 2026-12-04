/**
 * Api 1: the bridge's library and its reading service, through a bridge
 * session (`ManhwaSession`). See the manhwa API contract in the knowledge
 * base for the requests.
 */
import { fetchChapters } from "@/features/manhwa/api/chapters";
import { parseLibrary } from "@/features/manhwa/api/library";
import { progressSender } from "@/features/manhwa/progress/progressSenders";
import { pagesUrl, pageUrl, parsePages } from "@/features/manhwa/reader/pages";
import { probePage } from "@/features/manhwa/reader/probe";
import { ManhwaSession } from "@/features/manhwa/session/ManhwaSession";
import type { ManhwaApi1Feature } from "@/utils/capabilities/parse";
import type { ManhwaSource } from "./types";

export const api1Source = (
  feature: ManhwaApi1Feature,
  deviceId: () => string,
): ManhwaSource => ({
  api: 1,
  key: `1|${feature.exchangeUrl}|${feature.libraryUrl}|${feature.komgaUrl}`,
  maxConcurrentRequests: feature.maxConcurrentRequests,
  openSession: (options) =>
    new ManhwaSession({
      exchangeUrl: feature.exchangeUrl,
      token: options.token,
      limiter: options.limiter,
      gatewayHeaders: options.gatewayHeaders,
      onAccess: options.onAccess,
    }),
  fetchLibrary: async (session, signal) =>
    parseLibrary(
      await session.requestJson(feature.libraryUrl, { signal }),
      feature.libraryUrl,
    ),
  fetchChapters: (session, seriesId, signal) =>
    fetchChapters(
      (url) => session.requestJson(url, { signal }),
      feature.komgaUrl,
      seriesId,
    ),
  fetchPages: async (session, chapterId, signal) =>
    parsePages(
      await session.requestJson(pagesUrl(feature.komgaUrl, chapterId), {
        signal,
      }),
    ),
  pagesUrl: (chapterId) => pagesUrl(feature.komgaUrl, chapterId),
  pageUrl: (chapterId, page) =>
    pageUrl(feature.komgaUrl, chapterId, page.number),
  probe: (session, url) =>
    probePage((target, init) => session.request(target, init), url, "HEAD"),
  sendProgress: (session, entry) =>
    progressSender(
      (url, init) => session.request(url, init),
      feature.komgaUrl,
      deviceId(),
    )(entry),
});
