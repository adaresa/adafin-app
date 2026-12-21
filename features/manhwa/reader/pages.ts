// The strip's position counts images (tiles, several to a tall page);
// reading progress counts the source pages they show (`sourcePage`).
import {
  MANHWA_NEXT_CHAPTER_PREFETCH_PAGES,
  MANHWA_PAGE_RETRY_DELAYS_MS,
  MANHWA_READER_PAGES_AHEAD,
  MANHWA_READER_PAGES_BEHIND,
  MANHWA_TILE_BYTES_PER_PIXEL,
  MANHWA_UNKNOWN_PAGE_RATIO,
} from "@/constants/Manhwa";

export interface ReaderPage {
  /** 1-based place in the strip. */
  number: number;
  /** The 1-based source page this tile was cut from. */
  page?: number;
  version?: string;
  fileName: string;
  mediaType: string;
  width?: number;
  height?: number;
  sizeBytes?: number;
}

export const sourcePage = (
  image: Pick<ReaderPage, "number" | "page">,
): number => image.page ?? image.number;

export const sourcePageCount = (images: readonly ReaderPage[]): number =>
  images.reduce((most, image) => Math.max(most, sourcePage(image)), 0);

/** Strip position of the page's first image; the last one past the end. */
export const positionOfPage = (
  images: readonly ReaderPage[],
  page: number,
): number => {
  if (images.length === 0) return 0;
  const index = images.findIndex((image) => sourcePage(image) >= page);
  return index < 0 ? images.length : index + 1;
};

export const pageAtPosition = (
  images: readonly ReaderPage[],
  position: number,
): number => {
  if (images.length === 0) return 0;
  const index = Math.min(images.length, Math.max(1, position)) - 1;
  return sourcePage(images[index]);
};

/**
 * The page to record at a strip position. The last page counts only at the
 * strip's end, since recording it marks the chapter read and one page can run
 * to dozens of screens; until then the place is the page before, or 0 (nothing
 * to record) in a chapter of one page.
 */
export const recordedPage = (
  images: readonly ReaderPage[],
  position: number,
): number => {
  const page = pageAtPosition(images, position);
  return position >= images.length
    ? page
    : Math.min(page, sourcePageCount(images) - 1);
};

/** Its size when known, else an estimate from its pixels, else 0. */
export const expectedBytes = (image: ReaderPage): number =>
  image.sizeBytes ??
  (image.width && image.height
    ? Math.round(image.width * image.height * MANHWA_TILE_BYTES_PER_PIXEL)
    : 0);

const pageRatio = (page: ReaderPage, measured?: number): number => {
  if (measured && Number.isFinite(measured) && measured > 0) return measured;
  if (page.width && page.height) return page.height / page.width;
  return MANHWA_UNKNOWN_PAGE_RATIO;
};

export const pageHeight = (
  page: ReaderPage,
  width: number,
  measured?: number,
): number => Math.round(width * pageRatio(page, measured));

export interface ItemLayout {
  y: number;
  height: number;
  /** False while the height is only FlashList's estimate. */
  isHeightMeasured?: boolean;
}

/** The list's own layout of a page; sizes summed from the page list drift. */
export type LayoutOf = (index: number) => ItemLayout | undefined;

/**
 * Page tops as the strip really has them: after a jump FlashList keeps stale
 * `y`s for the pages after it, so from the first one above its predecessor
 * each page is placed after the one before by its height.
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

/** Index of the page that covers `y`, clamped; -1 when empty. */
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
 * The page covering the viewport's middle, 1-based; the page count once the
 * last page's bottom shows, as the server marks a chapter read only there.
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
  // An estimated last page can end the chapter early; 1pt of slack for
  // fractional scroll stops.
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
  // An estimated page is no position yet; the reader ignores 0.
  if (layoutOf(index)?.isHeightMeasured === false) return 0;
  return index + 1;
};

/** Pages to load, in order: the current one, then ahead, then behind. */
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

export const nearChapterEnd = (position: number, count: number): boolean =>
  count > 0 && position > count - MANHWA_NEXT_CHAPTER_PREFETCH_PAGES;

/** Undefined once the retry budget is spent. */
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
 * The newer of the locally queued read and the server's (`modified` vs
 * `readDate`); a finished chapter opens at its start again.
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

/**
 * Strip position a chapter opens at: the very tile it was left at on this
 * device, unless it was read later elsewhere, else its page's first tile.
 */
export const openingPosition = ({
  pages,
  strip,
  local,
  server,
}: {
  pages: readonly ReaderPage[];
  strip?: LocalProgress;
  local?: LocalProgress;
  server?: ServerProgress;
}): number => {
  if (
    strip &&
    time(strip.modified) >= time(local?.modified) &&
    time(strip.modified) >= time(server?.readDate)
  ) {
    return strip.position;
  }
  const page = resumePage({
    local,
    server,
    pagesCount: sourcePageCount(pages),
  });
  return Math.max(1, positionOfPage(pages, page));
};

const STATUS_FIRST_MAX = 240;
const STATUS_BLOCK = 120;

/**
 * One status (spinner or retry) per screen height: a page can be several
 * screens tall and would look black below a single one.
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
