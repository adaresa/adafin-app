/**
 * expo-image's disk cache for the flow tests: `Image.prefetch` fetches each
 * image over the phone's network (`network.ts`) with the headers it is given
 * and answers whether every one came back as an image, as the native cache
 * does. What was fetched is kept for the test to read. `setup.ts` installs it.
 */
import { appFetch } from "./network";

export interface CachedImage {
  url: string;
  headers: Record<string, string>;
  status: number;
  contentType?: string;
  bytes: number;
}

const fetched: CachedImage[] = [];

type PrefetchOptions =
  | string
  | { cachePolicy?: string; headers?: Record<string, string> };

const prefetchOne = async (url: string, headers: Record<string, string>) => {
  try {
    const response = await appFetch(url, { headers });
    const body = new Uint8Array(await response.arrayBuffer());
    const contentType = response.headers.get("content-type") ?? undefined;
    fetched.push({
      url,
      headers,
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
  /** Every image fetched into the cache so far, in order. */
  fetched: () => [...fetched],
  /** Empties it; call in `afterEach`. */
  clear() {
    fetched.length = 0;
  },
};
