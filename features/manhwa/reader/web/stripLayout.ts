import { pageHeight, type ReaderPage } from "../pages";

/** The top bar's height: a chapter starts below it, not under it. */
export const BAR = 64;

/** Where every page of a strip sits: a browser needs no measuring for it. */
export interface StripLayout {
  tops: number[];
  heights: number[];
  /** The bar's room included. */
  height: number;
}

export const stripLayout = (
  pages: readonly ReaderPage[],
  width: number,
  measured: Record<number, number>,
): StripLayout => {
  const tops: number[] = [];
  const heights: number[] = [];
  let height = BAR;
  for (const page of pages) {
    const own = pageHeight(page, width, measured[page.number]);
    tops.push(height);
    heights.push(own);
    height += own;
  }
  return { tops, heights, height };
};

/**
 * The scroll offset that keeps the picture in the middle of the window there
 * when the strip is laid out again: another width, or a page's real size.
 */
export const keepPlace = (
  before: StripLayout,
  after: StripLayout,
  scrollTop: number,
  viewportHeight: number,
): number => {
  const middle = scrollTop + viewportHeight / 2;
  // Past the pages is the end card, which keeps its size.
  if (middle >= before.height) return scrollTop + after.height - before.height;
  let index = 0;
  while (index + 1 < before.tops.length && before.tops[index + 1] <= middle) {
    index++;
  }
  const into = (middle - before.tops[index]) / (before.heights[index] || 1);
  return Math.max(
    0,
    after.tops[index] + into * after.heights[index] - viewportHeight / 2,
  );
};

export const READER_WIDTHS = [560, 680, 800, 960, 1200] as const;
export const READER_WIDTH_DEFAULT = 800;

/** The next width that way, or the same one at the end or the window's edge. */
export const stepWidth = (
  width: number,
  by: 1 | -1,
  windowWidth: number,
): number => {
  const shown = Math.min(width, windowWidth);
  return by > 0
    ? (READER_WIDTHS.find((step) => step > shown && shown < windowWidth) ??
        width)
    : ([...READER_WIDTHS].reverse().find((step) => step < shown) ?? width);
};

export const readWidth = (stored: number | undefined): number =>
  READER_WIDTHS.find((step) => step === stored) ?? READER_WIDTH_DEFAULT;
