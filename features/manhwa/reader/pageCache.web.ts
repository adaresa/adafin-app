// The browser's half of `pageCache.ts`. An `<img>` can't send the sign-in, so
// a page is fetched with it and kept as an address of this tab's own.
import type { ManhwaTransport } from "@/features/manhwa/session/transport";
import { perfRequest } from "@/utils/perf/trace";
import type { FetchToCache } from "./pageLoader";

const held = new Map<string, string>();

export const pageToDiskCache =
  (session: ManhwaTransport | null | undefined): FetchToCache =>
  async (url) => {
    if (held.has(url)) return true;
    const headers = session?.imageHeaders(url);
    if (!headers) return false;
    const done = perfRequest("page", url);
    const image = await fetch(url, { headers, credentials: "omit" })
      .then((response) => (response.ok ? response.blob() : undefined))
      .catch(() => undefined);
    done(image ? "cached" : "failed");
    if (!image) return false;
    if (!held.has(url)) held.set(url, URL.createObjectURL(image));
    return true;
  };

/** What to draw for a page `pageToDiskCache` brought. */
export const heldPage = (url: string): string | undefined => held.get(url);

/** Gives a page's memory back. The browser's own cache still has the file. */
export const releasePage = (url: string) => {
  const address = held.get(url);
  if (!address) return;
  URL.revokeObjectURL(address);
  held.delete(url);
};
