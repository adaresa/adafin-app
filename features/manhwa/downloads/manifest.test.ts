import type { ReaderPage } from "@/features/manhwa/reader/pages";
import {
  buildManifest,
  manifestPages,
  pageFileName,
  parseManifest,
} from "./manifest";

const CHAPTER = {
  bookId: "c1",
  seriesId: "s1",
  seriesTitle: "A Series",
  number: "1",
  numberSort: 1,
  downloadedAt: "2026-12-04T10:00:00.000Z",
};

describe("a downloaded chapter's manifest", () => {
  test("api 2's tiles keep their pages and the chapter's version, read back as the strip", () => {
    const tiles: ReaderPage[] = [1, 2, 2].map((page, index) => ({
      number: index + 1,
      page,
      version: "v7",
      fileName: "",
      mediaType: "image/jpeg",
      width: 720,
      height: 1600,
    }));
    const manifest = buildManifest(
      { ...CHAPTER, pagesCount: 2, chapterVersion: "v7" },
      tiles,
      () => 300_000,
    );
    expect(manifest.pages.map((page) => [page.n, page.p, page.file])).toEqual([
      [1, 1, "0001.jpg"],
      [2, 2, "0002.jpg"],
      [3, 2, "0003.jpg"],
    ]);
    expect(manifest.sizeBytes).toBe(900_000);
    const read = parseManifest(JSON.stringify(manifest));
    expect(read && manifestPages(read)).toEqual(tiles);
  });

  test("an api 1 chapter downloaded before tiles reads as it always did", () => {
    const pages: ReaderPage[] = [1, 2].map((number) => ({
      number,
      fileName: `${number}.png`,
      mediaType: "image/png",
    }));
    const manifest = buildManifest(
      { ...CHAPTER, pagesCount: 2 },
      pages,
      () => 10,
    );
    expect(manifest).not.toHaveProperty("chapterVersion");
    expect(manifest.pages.every((page) => page.p === undefined)).toBe(true);
    expect(manifestPages(manifest)).toEqual(pages);
    expect(pageFileName(pages[1])).toBe("0002.png");
  });
});
