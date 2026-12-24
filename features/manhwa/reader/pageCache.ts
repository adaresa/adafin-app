import { Image as ExpoImage } from "expo-image";
import type { ManhwaTransport } from "@/features/manhwa/session/transport";
import { perfRequest } from "@/utils/perf/trace";
import type { FetchToCache } from "./pageLoader";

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
