import {
  MANHWA_PAGE_RETRY_DELAYS_MS,
  MANHWA_TILE_BYTES_PER_PIXEL,
  MANHWA_UNKNOWN_PAGE_RATIO,
} from "@/constants/Manhwa";
import {
  expectedBytes,
  type ItemLayout,
  nearChapterEnd,
  pageAtPosition,
  pageHeight,
  pageIndexAt,
  pageRetryDelay,
  pageTops,
  pageUrl,
  pageWindow,
  parsePages,
  positionOfPage,
  type ReaderPage,
  readingPosition,
  resumePage,
  sourcePageCount,
  statusTops,
} from "./pages";

/** Layouts of pages stacked without gaps, as the list places them. */
const stacked = (heights: number[]) => {
  const layouts: ItemLayout[] = [];
  let y = 0;
  for (const height of heights) {
    layouts.push({ y, height });
    y += height;
  }
  return (index: number) => layouts[index];
};

describe("parsePages", () => {
  test("reads the page list in order, keeps sizes only when both are given, and the file size", () => {
    expect(
      parsePages([
        {
          number: 2,
          fileName: "002.webp",
          mediaType: "image/webp",
          width: 800,
          height: 2400,
          sizeBytes: 1,
        },
        { number: 1, fileName: "001.jpg", mediaType: "image/jpeg", width: 800 },
      ]),
    ).toEqual([
      { number: 1, fileName: "001.jpg", mediaType: "image/jpeg" },
      {
        number: 2,
        fileName: "002.webp",
        mediaType: "image/webp",
        width: 800,
        height: 2400,
        // For the space a download needs (§2.6).
        sizeBytes: 1,
      },
    ]);
  });

  test("drops entries without a usable number, duplicates and non-arrays", () => {
    expect(parsePages({ content: [] })).toEqual([]);
    expect(
      parsePages([
        null,
        { number: 0 },
        { number: 1.5 },
        { number: "3" },
        { number: 1, width: -5, height: 10 },
        { number: 1 },
      ]),
    ).toEqual([{ number: 1, fileName: "", mediaType: "" }]);
  });

  test("pageUrl is 1-based and escapes the book id", () => {
    expect(pageUrl("https://m.example.com/manhwa/api/v1", "A B", 3)).toBe(
      "https://m.example.com/manhwa/api/v1/books/A%20B/pages/3",
    );
  });
});

describe("pageHeight", () => {
  const page = { number: 1, fileName: "", mediaType: "" };

  test("comes from the server's size, so the strip does not jump as pages load", () => {
    expect(pageHeight({ ...page, width: 800, height: 12_000 }, 400)).toBe(6000);
  });

  test("a page without a size starts at the stand-in ratio, and the decoded size wins", () => {
    expect(pageHeight(page, 400)).toBe(
      Math.round(400 * MANHWA_UNKNOWN_PAGE_RATIO),
    );
    expect(pageHeight({ ...page, width: 800, height: 1600 }, 400, 3)).toBe(
      1200,
    );
  });
});

describe("readingPosition", () => {
  const layoutOf = stacked([1000, 1000, 1000, 1000]);

  test("is the page covering the middle of the viewport", () => {
    expect(readingPosition(layoutOf, 4, 0, 800)).toBe(1);
    expect(readingPosition(layoutOf, 4, 700, 800)).toBe(2);
    expect(readingPosition(layoutOf, 4, 1650, 800)).toBe(3);
  });

  test("counts the end of the strip as the last page, which marks the chapter read", () => {
    // The last page is tall: its top never reaches the middle of the screen.
    const tallEnd = stacked([1000, 1000, 5000]);
    expect(readingPosition(tallEnd, 3, 6200, 800)).toBe(3);
    // The middle is still on page 2 when the strip ends this way.
    const shortEnd = stacked([1000, 1000, 300]);
    expect(readingPosition(shortEnd, 3, 1500, 800)).toBe(3);
  });

  test("pages the list has only estimated give no position yet", () => {
    // Opened at page 3 before the list measured it: it and the page after
    // carry FlashList's small estimate, which put the strip's end (and the
    // middle of the screen) on the last page: "4 / 4" at open.
    const layouts = [
      { y: 0, height: 9000, isHeightMeasured: true },
      { y: 9000, height: 9000, isHeightMeasured: true },
      { y: 18000, height: 200, isHeightMeasured: false },
      { y: 18200, height: 200, isHeightMeasured: false },
    ];
    const at = (index: number) => layouts[index];
    expect(readingPosition(at, 4, 18000, 2400)).toBe(0);
    // Measured, the same offset is page 3.
    layouts[2] = { y: 18000, height: 9000, isHeightMeasured: true };
    layouts[3] = { y: 27000, height: 9000, isHeightMeasured: true };
    expect(readingPosition(at, 4, 18000, 2400)).toBe(3);
    expect(readingPosition(at, 4, 33600, 2400)).toBe(4);
  });

  // M10, the "9 pages left" card: a chapter opened at page 8 of 17 showed
  // "13 / 17". The list was at page 8, but FlashList kept positions of the
  // pages after it from before the jump, above page 8, even while scrolling
  // on (their heights were right; the layouts below are the emulator's,
  // rounded), and a search that took the strip as ordered landed on one.
  test("places pages after a stale layout by their heights", () => {
    const layouts: [number, number, boolean | undefined][] = [
      [0, 6556, undefined],
      [6703, 6556, undefined],
      [13407, 6556, undefined],
      [20110, 6556, undefined],
      [26813, 6556, undefined],
      [33517, 6556, undefined],
      [40220, 6556, undefined],
      [46923, 6597, true],
      [14514, 6837, true],
      [21351, 6556, undefined],
      [28068, 6556, undefined],
      [34785, 6556, undefined],
      [41488, 6503, true],
      [47991, 6636, true],
      [54627, 6556, undefined],
      [61184, 6556, undefined],
      [67740, 6556, undefined],
    ];
    const at = (index: number) => {
      const [y, height, isHeightMeasured] = layouts[index];
      return { y, height, isHeightMeasured };
    };
    expect(readingPosition(at, 17, 46923, 914)).toBe(8);
    // Scrolled on past page 8 (46923 + 6597): page 9, then page 10.
    expect(readingPosition(at, 17, 58054, 914)).toBe(9);
    expect(readingPosition(at, 17, 46923 + 6597 + 6837 + 100, 914)).toBe(10);
    // A last page measured before the jump, left above: not the end.
    layouts[16] = [20000, 6556, true];
    expect(readingPosition(at, 17, 46923, 914)).toBe(8);
  });

  test("ordered layouts are taken as they are", () => {
    const layouts = [
      { y: 0, height: 900 },
      { y: 1000, height: 900 },
      { y: 2000, height: 900 },
    ];
    expect(pageTops((index) => layouts[index], 3)).toEqual([0, 1000, 2000]);
    expect(pageIndexAt((index) => layouts[index], 3, 1950)).toBe(1);
  });

  test("a whole chapter on one screen is at its last page", () => {
    expect(readingPosition(stacked([200, 200]), 2, 0, 800)).toBe(2);
  });

  test("is 0 for an empty chapter", () => {
    expect(readingPosition(stacked([]), 0, 0, 800)).toBe(0);
    expect(pageIndexAt(stacked([]), 0, 10)).toBe(-1);
  });
});

describe("pageWindow", () => {
  test("is the current page, three ahead, then one behind", () => {
    expect(pageWindow(10, 120)).toEqual([10, 11, 12, 13, 9]);
  });

  test("stops at the chapter's ends", () => {
    expect(pageWindow(1, 3)).toEqual([1, 2, 3]);
    expect(pageWindow(3, 3)).toEqual([3, 2]);
    expect(pageWindow(0, 3)).toEqual([]);
  });
});

describe("nearChapterEnd", () => {
  test("is true within the last three pages", () => {
    expect(nearChapterEnd(117, 120)).toBe(false);
    expect(nearChapterEnd(118, 120)).toBe(true);
    expect(nearChapterEnd(120, 120)).toBe(true);
    expect(nearChapterEnd(1, 2)).toBe(true);
  });
});

describe("pageRetryDelay", () => {
  test("allows seven automatic retries over about two minutes, then a tap", () => {
    const delays = [0, 1, 2, 3, 4, 5, 6].map(pageRetryDelay);
    expect(delays.every((delay) => typeof delay === "number")).toBe(true);
    const total = MANHWA_PAGE_RETRY_DELAYS_MS.reduce((sum, ms) => sum + ms, 0);
    expect(total).toBeGreaterThanOrEqual(110_000);
    expect(total).toBeLessThanOrEqual(130_000);
    expect(pageRetryDelay(7)).toBeUndefined();
  });
});

describe("resumePage", () => {
  test("opens at the newer of the local queued read and the server's", () => {
    expect(
      resumePage({
        local: { position: 40, modified: "2026-12-01T10:00:00.000Z" },
        server: {
          page: 12,
          completed: false,
          readDate: "2026-11-30T09:00:00Z",
        },
        pagesCount: 120,
      }),
    ).toBe(40);
    // A web read after the local one wins.
    expect(
      resumePage({
        local: { position: 40, modified: "2026-12-01T10:00:00.000Z" },
        server: {
          page: 70,
          completed: false,
          readDate: "2026-12-01T11:00:00Z",
        },
        pagesCount: 120,
      }),
    ).toBe(70);
  });

  test("opens a finished chapter at its start", () => {
    expect(
      resumePage({
        server: {
          page: 120,
          completed: true,
          readDate: "2026-12-01T11:00:00Z",
        },
        pagesCount: 120,
      }),
    ).toBe(1);
    expect(
      resumePage({
        local: { position: 120, modified: "2026-12-01T10:00:00.000Z" },
        pagesCount: 120,
      }),
    ).toBe(1);
  });

  test("an undated server value loses to a local read", () => {
    expect(
      resumePage({
        local: { position: 5, modified: "2026-12-01T10:00:00.000Z" },
        server: { page: 50, completed: false },
        pagesCount: 120,
      }),
    ).toBe(5);
  });

  test("clamps to the chapter, for a book that shrank", () => {
    expect(
      resumePage({
        server: {
          page: 300,
          completed: false,
          readDate: "2026-12-01T11:00:00Z",
        },
        pagesCount: 120,
      }),
    ).toBe(120);
    expect(resumePage({ pagesCount: 120 })).toBe(1);
    expect(resumePage({ pagesCount: 0 })).toBe(1);
  });
});

describe("statusTops", () => {
  test("repeats a tall page's status every screen, so it shows from anywhere on the page", () => {
    expect(statusTops(6000, 900)).toEqual([
      240, 1140, 2040, 2940, 3840, 4740, 5640,
    ]);
  });

  test("a short page has one, in its middle", () => {
    expect(statusTops(300, 900)).toEqual([110]);
    expect(statusTops(40, 900)).toEqual([0]);
  });
});

describe("source pages over api 2's tiles", () => {
  // Three pages; the second cut into two tiles.
  const TILES: ReaderPage[] = [1, 2, 2, 3].map((page, index) => ({
    number: index + 1,
    page,
    fileName: "",
    mediaType: "image/jpeg",
    width: 720,
    height: 1600,
  }));
  const PAGES: ReaderPage[] = [1, 2, 3].map((number) => ({
    number,
    fileName: `${number}.jpg`,
    mediaType: "image/jpeg",
  }));

  test("count the pages the tiles were cut from", () => {
    expect(sourcePageCount(TILES)).toBe(3);
    expect(sourcePageCount(PAGES)).toBe(3);
    expect(sourcePageCount([])).toBe(0);
  });

  test("a page opens at its first tile; past the end, at the last", () => {
    expect(positionOfPage(TILES, 1)).toBe(1);
    expect(positionOfPage(TILES, 2)).toBe(2);
    expect(positionOfPage(TILES, 3)).toBe(4);
    expect(positionOfPage(TILES, 9)).toBe(4);
    expect(positionOfPage(PAGES, 2)).toBe(2);
    expect(positionOfPage([], 2)).toBe(0);
  });

  test("a strip position shows the page its tile was cut from", () => {
    expect(TILES.map((_, index) => pageAtPosition(TILES, index + 1))).toEqual([
      1, 2, 2, 3,
    ]);
    expect(pageAtPosition(TILES, 0)).toBe(1);
    expect(pageAtPosition(TILES, 99)).toBe(3);
    expect(pageAtPosition([], 1)).toBe(0);
  });

  test("a tile without a byte size is estimated from its pixels", () => {
    expect(expectedBytes(TILES[0])).toBe(
      Math.round(720 * 1600 * MANHWA_TILE_BYTES_PER_PIXEL),
    );
    expect(expectedBytes({ ...PAGES[0], sizeBytes: 1234 })).toBe(1234);
    expect(expectedBytes(PAGES[0])).toBe(0);
  });
});
