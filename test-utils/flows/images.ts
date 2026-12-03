/**
 * expo-image's disk cache for the flow tests: `Image.prefetch` fetches each
 * image over the phone's network (`network.ts`) with the headers it is given
 * and answers whether every one came back as an image, as the native cache
 * does. Every attempt is kept for the test to read, from the moment it starts,
 * with whether the phone was offline then. `setup.ts` installs it.
 */
import { appFetch, network } from "./network";

export interface CachedImage {
  url: string;
  headers: Record<string, string>;
  /** The phone had no connection when the fetch started. */
  offline: boolean;
  /** Filled in once the answer is in; none when the fetch failed. */
  status?: number;
  contentType?: string;
  bytes?: number;
}

const fetched: CachedImage[] = [];

type PrefetchOptions =
  | string
  | { cachePolicy?: string; headers?: Record<string, string> };

const prefetchOne = async (url: string, headers: Record<string, string>) => {
  const attempt: CachedImage = { url, headers, offline: !network.online };
  fetched.push(attempt);
  try {
    const response = await appFetch(url, { headers });
    const body = new Uint8Array(await response.arrayBuffer());
    const contentType = response.headers.get("content-type") ?? undefined;
    Object.assign(attempt, {
      status: response.status,
      contentType,
      bytes: body.byteLength,
    });
    return response.ok && Boolean(contentType?.startsWith("image/"));
  } catch {
    return false;
  }
};

/** `Image.prefetch`, as the native cache answers it. */
export const prefetch = async (
  urls: string | string[],
  options?: PrefetchOptions,
): Promise<boolean> => {
  const headers = typeof options === "object" ? (options.headers ?? {}) : {};
  const results = await Promise.all(
    (Array.isArray(urls) ? urls : [urls]).map((url) =>
      prefetchOne(url, headers),
    ),
  );
  return results.every(Boolean);
};

export const imageCache = {
  /** Every fetch into the cache started so far, in order. */
  fetched: () => [...fetched],
  /** Empties it; call in `afterEach`. */
  clear() {
    fetched.length = 0;
  },
};
