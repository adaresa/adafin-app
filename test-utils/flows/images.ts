/**
 * expo-image's disk cache for the flow tests: `Image.prefetch` fetches each
 * image over the phone's network (`network.ts`) with the headers it is given
 * and answers whether every one came back as an image, as the native cache
 * does. Every attempt is kept for the test to read, from the moment it starts,
 * with whether the phone was offline then. `Image.getCachePathAsync` finds an
 * image once a fetch of it came back. `setup.ts` installs both.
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
/** The images a fetch brought back, as the disk cache keeps them. */
const onDisk = new Set<string>();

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
    const cached = response.ok && Boolean(contentType?.startsWith("image/"));
    if (cached) onDisk.add(url);
    return cached;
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

/** `Image.getCachePathAsync`: where an image is on disk, if it is. */
export const getCachePathAsync = async (url: string): Promise<string | null> =>
  onDisk.has(url) ? `/cache/images/${encodeURIComponent(url)}` : null;

export const imageCache = {
  /** Every fetch into the cache started so far, in order. */
  fetched: () => [...fetched],
  /** Empties it; call in `afterEach`. */
  clear() {
    fetched.length = 0;
    onDisk.clear();
  },
};
