import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { MANHWA_PROGRESS_SETTLE_MS } from "@/adafin/constants";
import type { ReaderPage } from "./pages";
import { useReaderProgress } from "./useReaderProgress";

// The queue and its network side are covered in progressQueue.test.ts; here
// only what the reader hands it matters.
const mockRecordProgress = jest.fn();
jest.mock("@/adafin/manhwa/progress/progressSync", () => ({
  recordProgress: (...args: unknown[]) => mockRecordProgress(...args),
  flushProgress: () => Promise.resolve(undefined),
}));
const mockRemember = jest.fn();
jest.mock("@/adafin/manhwa/progress/places", () => ({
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
) => {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(
    () =>
      useReaderProgress({
        scope: SCOPE,
        bookId: "BOOK1",
        seriesId: "SERIES1",
        pages: PAGES,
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
      href: "3.jpg",
      mediaType: "image/jpeg",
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

  test("does not write the same page twice", async () => {
    const { result, unmount } = await setup(1);
    result.current.onUserScroll();
    result.current.onPosition(4);
    jest.advanceTimersByTime(MANHWA_PROGRESS_SETTLE_MS);
    result.current.commit();
    await unmount();
    expect(positions()).toEqual([4]);
  });

  // M10: the cards read this place while the bridge library still lags.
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

  // M15: Continue moves on from a finished chapter without the chapter list.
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
});
