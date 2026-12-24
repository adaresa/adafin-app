// The browser's half of `pageCache.ts`. An `<img>` can't send the sign-in, so
// a page is fetched with it and kept as an address of this tab's own.
import type { ManhwaTransport } from "@/features/manhwa/session/transport";
import { perfRequest } from "@/utils/perf/trace";
import type { FetchToCache } from "./pageLoader";

const held = new Map<string, string>();
/** The open chapter's pages; none while no chapter is open. */
let open: ReadonlySet<string> | undefined;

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
    // Without a reader left, nothing would give the page back.
    if (!image || !open) return false;
    if (!held.has(url)) held.set(url, URL.createObjectURL(image));
    return true;
  };

/** What to draw for a page `pageToDiskCache` brought. */
export const heldPage = (url: string): string | undefined => held.get(url);

export const openPages = (urls: readonly string[]) => {
  open = new Set(urls);
};

export const closePages = () => {
  open = undefined;
};

/**
 * Gives back the memory of every page the open chapter doesn't draw, those
 * fetched ahead for a chapter nobody opened included. The browser's own cache
 * still has the files.
 */
export const releasePages = () => {
  for (const [url, address] of held) {
    if (open?.has(url)) continue;
    URL.revokeObjectURL(address);
    held.delete(url);
  }
};
