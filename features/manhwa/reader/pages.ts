/**
 * A chapter's images and where they sit in the reader.
 *
 * The list comes from the source (`features/manhwa/source/`): api 1's pages,
 * or api 2's tiles, several to a tall page. Its sizes give each image its
 * height before it arrives, so the strip never jumps as they load; one
 * without a size starts at MANHWA_UNKNOWN_PAGE_RATIO and is corrected once
 * it decodes. The strip's position counts images; reading progress counts
 * the source pages they show (`sourcePage`).
 */
import {
  MANHWA_NEXT_CHAPTER_PREFETCH_PAGES,
  MANHWA_PAGE_RETRY_DELAYS_MS,
  MANHWA_READER_PAGES_AHEAD,
  MANHWA_READER_PAGES_BEHIND,
  MANHWA_TILE_BYTES_PER_PIXEL,
  MANHWA_UNKNOWN_PAGE_RATIO,
} from "@/constants/Manhwa";

export interface ReaderPage {
  /** 1-based place in the strip: api 1's page number, api 2's tile + 1. */
  number: number;
  /**
   * The 1-based source page this image shows, when it is not `number`
   * (api 2: the page a tile was cut from).
   */
  page?: number;
  /** The chapter's version, which api 2's tile URLs carry. */
  version?: string;
  fileName: string;
  mediaType: string;
  width?: number;
  height?: number;
  /** The file's size, for the space a download needs. */
  sizeBytes?: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const dimension = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : undefined;

/** The 1-based source page an image of the strip shows. */
export const sourcePage = (
  image: Pick<ReaderPage, "number" | "page">,
): number => image.page ?? image.number;

/** How many source pages the strip's images show. */
export const sourcePageCount = (images: readonly ReaderPage[]): number =>
  images.reduce((most, image) => Math.max(most, sourcePage(image)), 0);

/**
 * The 1-based strip position where source page `page` starts: its first
 * image, or the next one after it when it has none; the last image past the
 * end. 0 for an empty strip.
 */
export const positionOfPage = (
  images: readonly ReaderPage[],
  page: number,
): number => {
  if (images.length === 0) return 0;
  const index = images.findIndex((image) => sourcePage(image) >= page);
  return index < 0 ? images.length : index + 1;
};

/** The source page at a 1-based strip position, clamped to the strip. */
export const pageAtPosition = (
  images: readonly ReaderPage[],
  position: number,
): number => {
  if (images.length === 0) return 0;
  const index = Math.min(images.length, Math.max(1, position)) - 1;
  return sourcePage(images[index]);
};

/**
 * The bytes an image will take: the server's size when it gives one (api 1),
 * else an estimate from its pixels (api 2's tiles), else 0.
 */
export const expectedBytes = (image: ReaderPage): number =>
  image.sizeBytes ??
  (image.width && image.height
    ? Math.round(image.width * image.height * MANHWA_TILE_BYTES_PER_PIXEL)
    : 0);

export const pagesUrl = (komgaUrl: string, bookId: string): string =>
  `${komgaUrl}/books/${encodeURIComponent(bookId)}/pages`;

export const pageUrl = (
  komgaUrl: string,
  bookId: string,
  page: number,
): string => `${pagesUrl(komgaUrl, bookId)}/${page}`;

/**
 * The page list, read defensively: entries without a usable number are
 * dropped, the rest sorted. A size counts only when both sides are given.
 */
export const parsePages = (body: unknown): ReaderPage[] => {
  if (!Array.isArray(body)) return [];
  const pages: ReaderPage[] = [];
  const seen = new Set<number>();
  for (const entry of body) {
    if (!isRecord(entry)) continue;
    const number = entry.number;
    if (typeof number !== "number" || !Number.isInteger(number) || number < 1) {
      continue;
    }
    if (seen.has(number)) continue;
    seen.add(number);
    const width = dimension(entry.width);
    const height = dimension(entry.height);
    const sizeBytes = dimension(entry.sizeBytes);
    pages.push({
      number,
      fileName: typeof entry.fileName === "string" ? entry.fileName : "",
      mediaType: typeof entry.mediaType === "string" ? entry.mediaType : "",
      ...(width && height ? { width, height } : {}),
      ...(sizeBytes ? { sizeBytes } : {}),
    });
  }
  return pages.sort((a, b) => a.number - b.number);
};

/**
 * Height over width of a page: the decoded image's when known, else the
 * server's, else the stand-in.
 */
const pageRatio = (page: ReaderPage, measured?: number): number => {
  if (measured && Number.isFinite(measured) && measured > 0) return measured;
  if (page.width && page.height) return page.height / page.width;
  return MANHWA_UNKNOWN_PAGE_RATIO;
};

/** A page's height when drawn at `width`, in whole points. */
export const pageHeight = (
  page: ReaderPage,
  width: number,
  measured?: number,
): number => Math.round(width * pageRatio(page, measured));

/** Where the list placed one page, from the top of the first. */
export interface ItemLayout {
  y: number;
  height: number;
  /** FlashList's flag: false while the height is only its estimate. */
  isHeightMeasured?: boolean;
}

/**
 * Reads the list's own layout of a page. It has to be the list's: FlashList
 * places pages it has not drawn yet at an estimated height, so offsets summed
 * from the page sizes drift from the scroll position until every page above
 * has been drawn once (a chapter resumed at page 40, for one).
 */
export type LayoutOf = (index: number) => ItemLayout | undefined;

/**
 * The top of each page as the strip really has it. FlashList's layouts are
 * taken as they are while they run down the strip; from the first one that
 * sits above the page before it, each page is placed right after the one
 * before, by its height. Right after a jump to a page (the reader opening at
 * its saved place), FlashList keeps the positions of the pages after it from
 * before the jump, while their heights are right. Stops at the first page
 * with no layout.
 */
export const pageTops = (layoutOf: LayoutOf, count: number): number[] => {
  const tops: number[] = [];
  let previous: ItemLayout | undefined;
  let stale = false;
  for (let index = 0; index < count; index++) {
    const layout = layoutOf(index);
    if (!layout) break;
    let top = layout.y;
    if (previous) {
      const previousTop = tops[index - 1];
      if (stale || top < previousTop) {
        stale = true;
        top = previousTop + previous.height;
      }
    }
    tops.push(top);
    previous = layout;
  }
  return tops;
};

/**
 * Index of the page that covers `y`, clamped to the strip; -1 when empty. A
 * chapter has at most a few hundred pages, so walking them is cheap.
 */
export const pageIndexAt = (
  layoutOf: LayoutOf,
  count: number,
  y: number,
  tops: number[] = pageTops(layoutOf, count),
): number => {
  if (count <= 0) return -1;
  let found = 0;
  for (let index = 0; index < tops.length; index++) {
    if (tops[index] > y) break;
    found = index;
  }
  return found;
};

/**
 * The reading position, 1-based: the page covering the middle of the
 * viewport. Once the bottom of the last page is on screen the position is the
 * page count, because a tall last page may never cover the middle and the
 * server marks a chapter read only at its last page.
 */
export const readingPosition = (
  layoutOf: LayoutOf,
  count: number,
  scrollY: number,
  viewportHeight: number,
): number => {
  if (count <= 0) return 0;
  const tops = pageTops(layoutOf, count);
  const last = layoutOf(count - 1);
  // Only a last page the list has measured: its estimate can sit far above
  // the real one and end the chapter early. One point of slack: scroll views
  // stop on fractional pixels.
  if (
    last &&
    tops.length === count &&
    last.isHeightMeasured !== false &&
    scrollY + viewportHeight >= tops[count - 1] + last.height - 1
  ) {
    return count;
  }
  const index = pageIndexAt(
    layoutOf,
    count,
    scrollY + viewportHeight / 2,
    tops,
  );
  // A page placed by an estimate is no position yet: 0, which the reader
  // ignores until the list has measured where the pages really are.
  if (layoutOf(index)?.isHeightMeasured === false) return 0;
  return index + 1;
};

/**
 * Pages to have loaded around `position`, in the order they are wanted: the
 * current one, then ahead, then behind.
 */
export const pageWindow = (position: number, count: number): number[] => {
  if (count <= 0 || position < 1) return [];
  const current = Math.min(position, count);
  const pages = [current];
  for (let step = 1; step <= MANHWA_READER_PAGES_AHEAD; step++) {
    if (current + step <= count) pages.push(current + step);
  }
  for (let step = 1; step <= MANHWA_READER_PAGES_BEHIND; step++) {
    if (current - step >= 1) pages.push(current - step);
  }
  return pages;
};

/** Whether the reader is close enough to the end to warm up the next chapter. */
export const nearChapterEnd = (position: number, count: number): boolean =>
  count > 0 && position > count - MANHWA_NEXT_CHAPTER_PREFETCH_PAGES;

/**
 * The wait before automatic retry `attempt` (0-based) of a failed page, or
 * undefined once the budget is spent and the page should offer a tap.
 */
export const pageRetryDelay = (attempt: number): number | undefined =>
  MANHWA_PAGE_RETRY_DELAYS_MS[attempt];

export interface ServerProgress {
  page: number;
  completed: boolean;
  readDate?: string;
}

export interface LocalProgress {
  position: number;
  modified: string;
}

const time = (value: string | undefined): number => {
  if (!value) return Number.NEGATIVE_INFINITY;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? Number.NEGATIVE_INFINITY : parsed;
};

/**
 * The page a chapter opens at: the newer of the read still queued on this
 * device and the server's, compared by the local `modified` and the server's
 * `readDate`. A finished chapter opens at its start again, as the web reader
 * does. Always within 1…pagesCount.
 */
export const resumePage = ({
  local,
  server,
  pagesCount,
}: {
  local?: LocalProgress;
  server?: ServerProgress;
  pagesCount: number;
}): number => {
  if (pagesCount <= 0) return 1;
  let page: number;
  let completed: boolean;
  if (local && (!server || time(local.modified) >= time(server.readDate))) {
    page = local.position;
    completed = local.position >= pagesCount;
  } else if (server) {
    page = server.page;
    completed = server.completed;
  } else {
    return 1;
  }
  if (completed || !Number.isFinite(page)) return 1;
  return Math.min(pagesCount, Math.max(1, Math.floor(page)));
};

/** Where a page's spinner or retry button goes, at most this far from its top. */
const STATUS_FIRST_MAX = 240;
/** Room the status block needs below its top. */
const STATUS_BLOCK = 120;

/**
 * Tops of the copies of a page's status (spinner, or the retry button), one
 * per screen height. A webtoon page can be several screens tall; a single
 * status at its top would leave a waiting or failed page looking like a
 * black screen from anywhere below it.
 */
export const statusTops = (
  height: number,
  viewportHeight: number,
): number[] => {
  const first = Math.max(0, Math.min(STATUS_FIRST_MAX, height / 2 - 40));
  const tops = [first];
  if (viewportHeight <= 0) return tops;
  for (
    let top = first + viewportHeight;
    top + STATUS_BLOCK <= height;
    top += viewportHeight
  ) {
    tops.push(top);
  }
  return tops;
};
