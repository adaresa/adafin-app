import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { MANHWA_PROGRESS_SETTLE_MS } from "@/constants/Manhwa";
import type { Chapter } from "@/features/manhwa/api/chapters";
import { manhwaQueryKeys } from "@/features/manhwa/api/queryKeys";
import { stripPlaceIn } from "@/features/manhwa/progress/stripPlaces";
import type { ReaderPage } from "./pages";
import { useReaderProgress, withReadProgress } from "./useReaderProgress";

// The queue and its network side are covered in progressQueue.test.ts; here
// only what the reader hands it matters.
const mockRecordProgress = jest.fn();
jest.mock("@/features/manhwa/progress/progressSync", () => ({
  recordProgress: (...args: unknown[]) => mockRecordProgress(...args),
  flushProgress: () => Promise.resolve(undefined),
}));
const mockRemember = jest.fn();
jest.mock("@/features/manhwa/progress/places", () => ({
  knownPlaces: { remember: (...args: unknown[]) => mockRemember(...args) },
}));

const SCOPE = { serverKey: "https://media.example.com", userId: "user-1" };
const PAGES: ReaderPage[] = Array.from({ length: 10 }, (_, index) => ({
  number: index + 1,
  fileName: `${index + 1}.jpg`,
  mediaType: "image/jpeg",
}));

// The hook's callbacks only touch refs and timers, so no act() is needed.
const setup = (
  openedAt: number,
  nextChapter?: { bookId: string; number: string; pages: number },
  client = new QueryClient(),
  pages: ReaderPage[] = PAGES,
) => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(
    () =>
      useReaderProgress({
        scope: SCOPE,
        bookId: "BOOK1",
        seriesId: "SERIES1",
        pages,
        openedAt,
        chapterNumber: "52",
        nextChapter,
      }),
    { wrapper },
  );
};

const positions = () =>
  mockRecordProgress.mock.calls.map(([entry]) => entry.position as number);

beforeEach(() => {
  jest.useFakeTimers();
  mockRecordProgress.mockClear();
  mockRemember.mockClear();
});

afterEach(() => {
  jest.useRealTimers();
});

describe("useReaderProgress", () => {
  test("writes a page once it has held for the settle time", async () => {
    const { result } = await setup(1);
    result.current.onUserScroll();
    result.current.onPosition(2);
    result.current.onPosition(3);
    jest.advanceTimersByTime(MANHWA_PROGRESS_SETTLE_MS - 1);
    expect(positions()).toEqual([]);
    jest.advanceTimersByTime(1);
    expect(positions()).toEqual([3]);
    expect(mockRecordProgress.mock.calls[0][0]).toMatchObject({
      ...SCOPE,
      bookId: "BOOK1",
      seriesId: "SERIES1",
      pagesCount: 10,
    });
  });

  test("ignores what the list reports before it reached the saved page", async () => {
    // A list that has not scrolled to page 7 yet reports page 1; writing that
    // would move the saved place back to the start.
    const { result, unmount } = await setup(7);
    result.current.onPosition(1);
    jest.advanceTimersByTime(MANHWA_PROGRESS_SETTLE_MS * 2);
    await unmount();
    expect(positions()).toEqual([]);
  });

  test("counts positions once the list reached the saved page", async () => {
    const { result } = await setup(7);
    result.current.onPosition(7);
    result.current.onPosition(8);
    jest.advanceTimersByTime(MANHWA_PROGRESS_SETTLE_MS);
    expect(positions()).toEqual([8]);
  });

  test("opening and closing without moving writes nothing", async () => {
    const { result, unmount } = await setup(1);
    result.current.onPosition(1);
    await unmount();
    expect(positions()).toEqual([]);
  });

  test("closing writes the current page at once, and the last page marks the chapter read", async () => {
    const { result, unmount } = await setup(1);
    result.current.onUserScroll();
    result.current.onPosition(10);
    await unmount();
    expect(positions()).toEqual([10]);
    expect(mockRecordProgress.mock.calls[0][0]).toMatchObject({
      position: 10,
      pagesCount: 10,
    });
  });

  test("scrolling back after the end leaves the chapter finished", async () => {
    const { result, unmount } = await setup(1);
    result.current.onUserScroll();
    result.current.onPosition(10);
    jest.advanceTimersByTime(MANHWA_PROGRESS_SETTLE_MS);
    result.current.onPosition(8);
    await unmount();
    expect(positions()).toEqual([10]);
  });

  test("does not write the same page twice", async () => {
    const { result, unmount } = await setup(1);
    result.current.onUserScroll();
    result.current.onPosition(4);
    jest.advanceTimersByTime(MANHWA_PROGRESS_SETTLE_MS);
    result.current.commit();
    await unmount();
    expect(positions()).toEqual([4]);
  });

  // The cards read this place while the bridge library still lags.
  test("keeps the place it writes, with the chapter's number", async () => {
    const { result } = await setup(1);
    result.current.onUserScroll();
    result.current.onPosition(6);
    jest.advanceTimersByTime(MANHWA_PROGRESS_SETTLE_MS);
    expect(mockRemember).toHaveBeenCalledWith(
      expect.objectContaining({
        ...SCOPE,
        seriesId: "SERIES1",
        bookId: "BOOK1",
        number: "52",
        page: 6,
        pages: 10,
      }),
    );
    const { at } = mockRemember.mock.calls[0][0];
    expect(new Date(at).toISOString()).toBe(
      mockRecordProgress.mock.calls[0][0].modified,
    );
  });

  // Continue moves on from a finished chapter without the chapter list.
  test("keeps the next chapter with the place when the reader knows it", async () => {
    const next = { bookId: "BOOK2", number: "53", pages: 12 };
    const { result } = await setup(1, next);
    result.current.onUserScroll();
    result.current.onPosition(10);
    jest.advanceTimersByTime(MANHWA_PROGRESS_SETTLE_MS);
    expect(mockRemember).toHaveBeenCalledWith(
      expect.objectContaining({ bookId: "BOOK1", page: 10, next }),
    );
  });

  test("a write goes into the cached chapter list at once, keeping the list's time", async () => {
    const client = new QueryClient();
    const key = manhwaQueryKeys.chapters(
      SCOPE.serverKey,
      SCOPE.userId,
      "SERIES1",
    );
    client.setQueryData<Chapter[]>(key, [chapter("BOOK1"), chapter("BOOK2")], {
      updatedAt: 1_000,
    });
    const { result } = await setup(1, undefined, client);
    result.current.onUserScroll();
    result.current.onPosition(6);
    jest.advanceTimersByTime(MANHWA_PROGRESS_SETTLE_MS);

    const [read, other] = client.getQueryData<Chapter[]>(key) ?? [];
    expect(read.progress).toEqual({
      page: 6,
      completed: false,
      readDate: mockRecordProgress.mock.calls[0][0].modified,
    });
    expect(other.progress).toBeUndefined();
    expect(client.getQueryState(key)?.dataUpdatedAt).toBe(1_000);
    client.clear();
  });

  test("closing after a write asks for the library again, never the chapter list", async () => {
    const client = new QueryClient();
    const invalidate = jest.spyOn(client, "invalidateQueries");
    const { result, unmount } = await setup(1, undefined, client);
    result.current.onUserScroll();
    result.current.onPosition(4);
    await unmount();
    await Promise.resolve();
    await Promise.resolve();

    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual(
      [manhwaQueryKeys.library(SCOPE.serverKey, SCOPE.userId)],
    );
    client.clear();
  });

  test("closing without a write asks the server for nothing", async () => {
    const client = new QueryClient();
    const invalidate = jest.spyOn(client, "invalidateQueries");
    const { result, unmount } = await setup(1, undefined, client);
    result.current.onPosition(1);
    await unmount();
    await Promise.resolve();
    await Promise.resolve();

    expect(invalidate).not.toHaveBeenCalled();
    client.clear();
  });
});

const chapter = (id: string, progress?: Chapter["progress"]): Chapter => ({
  id,
  number: id,
  numberSort: 1,
  pagesCount: 10,
  ...(progress ? { progress } : {}),
});

describe("withReadProgress", () => {
  const readDate = "2026-12-03T10:00:00.000Z";

  test("the last page completes the chapter", () => {
    const [read] =
      withReadProgress([chapter("BOOK1")], {
        bookId: "BOOK1",
        page: 10,
        pagesCount: 10,
        readDate,
      }) ?? [];
    expect(read.progress).toEqual({ page: 10, completed: true, readDate });
  });

  test("reading a finished chapter again leaves it finished, as the server does", () => {
    const finished = chapter("BOOK1", { page: 10, completed: true });
    const [read] =
      withReadProgress([finished], {
        bookId: "BOOK1",
        page: 3,
        pagesCount: 10,
        readDate,
      }) ?? [];
    expect(read.progress).toEqual({ page: 3, completed: true, readDate });
  });

  test("a list without the chapter, or no list, is left as it is", () => {
    const list = [chapter("BOOK2")];
    const read = { bookId: "BOOK1", page: 3, pagesCount: 10, readDate };
    expect(withReadProgress(list, read)).toBe(list);
    expect(withReadProgress(undefined, read)).toBeUndefined();
  });
});

describe("useReaderProgress over tiles", () => {
  // Three pages: the second cut into three tiles.
  const TILES: ReaderPage[] = [1, 2, 2, 2, 3].map((page, index) => ({
    number: index + 1,
    page,
    version: "v1",
    fileName: "",
    mediaType: "image/jpeg",
    width: 720,
    height: 1500,
  }));

  test("records the page a tile was cut from, and counts pages, not tiles", async () => {
    const { result } = await setup(1, undefined, undefined, TILES);
    result.current.onUserScroll();
    result.current.onPosition(3);
    jest.advanceTimersByTime(MANHWA_PROGRESS_SETTLE_MS);
    expect(mockRecordProgress.mock.calls[0][0]).toMatchObject({
      position: 2,
      pagesCount: 3,
    });
    expect(mockRemember.mock.calls[0][0]).toMatchObject({ page: 2, pages: 3 });
  });

  test("moving between tiles of one page writes nothing new", async () => {
    const { result } = await setup(1, undefined, undefined, TILES);
    result.current.onUserScroll();
    result.current.onPosition(2);
    jest.advanceTimersByTime(MANHWA_PROGRESS_SETTLE_MS);
    result.current.onPosition(4);
    jest.advanceTimersByTime(MANHWA_PROGRESS_SETTLE_MS);
    expect(positions()).toEqual([2]);
  });

  // The last page can run to dozens of screens: finished at its top, it was
  // read, and deleted after reading, before the reader saw it.
  test("reaching the last page does not finish the chapter before its end", async () => {
    const tiles = [...TILES, { ...TILES[4], number: 6 }];
    const { result } = await setup(1, undefined, undefined, tiles);
    result.current.onUserScroll();
    result.current.onPosition(5);
    jest.advanceTimersByTime(MANHWA_PROGRESS_SETTLE_MS);
    expect(positions()).toEqual([2]);
    result.current.onPosition(6);
    jest.advanceTimersByTime(MANHWA_PROGRESS_SETTLE_MS);
    expect(positions()).toEqual([2, 3]);
  });

  test("keeps the tile it was left at, until the chapter is finished", async () => {
    const { result } = await setup(1, undefined, undefined, TILES);
    result.current.onUserScroll();
    result.current.onPosition(3);
    jest.advanceTimersByTime(MANHWA_PROGRESS_SETTLE_MS);
    result.current.onPosition(4);
    jest.advanceTimersByTime(MANHWA_PROGRESS_SETTLE_MS);
    // One page for the server, the exact tile for this device.
    expect(positions()).toEqual([2]);
    expect(stripPlaceIn(SCOPE, "BOOK1", TILES)?.position).toBe(4);
    // A new edition is cut differently.
    const other = TILES.map((tile) => ({ ...tile, version: "v2" }));
    expect(stripPlaceIn(SCOPE, "BOOK1", other)).toBeUndefined();
    expect(stripPlaceIn(SCOPE, "BOOK1", TILES.slice(1))).toBeUndefined();

    result.current.onPosition(5);
    jest.advanceTimersByTime(MANHWA_PROGRESS_SETTLE_MS);
    expect(stripPlaceIn(SCOPE, "BOOK1", TILES)).toBeUndefined();
  });

  test("a chapter of one tall page is finished at its end, and only there", async () => {
    const tiles = [1, 2, 3].map((number) => ({ ...TILES[0], number }));
    const { result } = await setup(1, undefined, undefined, tiles);
    result.current.onUserScroll();
    result.current.onPosition(2);
    jest.advanceTimersByTime(MANHWA_PROGRESS_SETTLE_MS);
    expect(positions()).toEqual([]);
    result.current.onPosition(3);
    jest.advanceTimersByTime(MANHWA_PROGRESS_SETTLE_MS);
    expect(positions()).toEqual([1]);
    expect(mockRecordProgress.mock.calls[0][0].pagesCount).toBe(1);
  });

  test("the last tile finishes the chapter", async () => {
    const { result } = await setup(1, undefined, undefined, TILES);
    result.current.onUserScroll();
    result.current.onPosition(5);
    jest.advanceTimersByTime(MANHWA_PROGRESS_SETTLE_MS);
    expect(mockRecordProgress.mock.calls[0][0]).toMatchObject({
      position: 3,
      pagesCount: 3,
    });
  });
});
