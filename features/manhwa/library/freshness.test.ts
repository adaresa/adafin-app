import {
  MANHWA_LIBRARY_REFRESH_MS,
  MANHWA_LIBRARY_STALE_MS,
} from "@/constants/Manhwa";
import type { Chapter } from "@/features/manhwa/api/chapters";
import { chaptersBehindLibrary, libraryFreshness } from "./freshness";

const chapter = (n: number): Chapter => ({
  id: `book-${n}`,
  number: String(n),
  numberSort: n,
  pagesCount: 4,
});

describe("libraryFreshness", () => {
  test("Read polls once a minute while in front, and a minute-old library is stale there", () => {
    expect(libraryFreshness({ poll: true, focused: true })).toEqual({
      staleTime: MANHWA_LIBRARY_REFRESH_MS,
      refetchInterval: MANHWA_LIBRARY_REFRESH_MS,
    });
    expect(libraryFreshness({ poll: true, focused: false })).toEqual({
      staleTime: MANHWA_LIBRARY_REFRESH_MS,
      refetchInterval: false,
    });
  });

  test("every other screen never polls and uses the cached library for minutes", () => {
    for (const focused of [true, false]) {
      expect(libraryFreshness({ poll: false, focused })).toEqual({
        staleTime: MANHWA_LIBRARY_STALE_MS,
        refetchInterval: false,
      });
    }
    expect(MANHWA_LIBRARY_STALE_MS).toBeGreaterThanOrEqual(60_000);
  });
});

describe("chaptersBehindLibrary", () => {
  const chapters = [chapter(1), chapter(2)];

  test("a library asked since that counts more chapters puts the list behind", () => {
    expect(
      chaptersBehindLibrary({
        chapters,
        chaptersAt: 1_000,
        libraryCount: 3,
        libraryAt: 2_000,
      }),
    ).toBe(true);
  });

  test("a list asked after the library is not behind, whatever it counts, so it is asked once", () => {
    expect(
      chaptersBehindLibrary({
        chapters,
        chaptersAt: 3_000,
        libraryCount: 3,
        libraryAt: 2_000,
      }),
    ).toBe(false);
  });

  test("the same count, fewer, no list or no library entry leave it alone", () => {
    const base = { chapters, chaptersAt: 1_000, libraryAt: 2_000 };
    expect(chaptersBehindLibrary({ ...base, libraryCount: 2 })).toBe(false);
    expect(chaptersBehindLibrary({ ...base, libraryCount: 1 })).toBe(false);
    expect(chaptersBehindLibrary({ ...base, libraryCount: undefined })).toBe(
      false,
    );
    expect(
      chaptersBehindLibrary({ ...base, chapters: undefined, libraryCount: 3 }),
    ).toBe(false);
  });
});
