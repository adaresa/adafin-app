import type { Chapter } from "@/features/manhwa/api/chapters";
import type { DownloadRecord } from "./downloadIndex";
import {
  buildManifest,
  looksLikeImage,
  manifestPages,
  pageFileName,
} from "./manifest";
import {
  formatBytes,
  nextUnread,
  notYetDownloaded,
  unreadChapters,
} from "./selection";

const chapters: Chapter[] = [1, 2, 3, 4, 5, 6].map((n) => ({
  id: `B${n}`,
  number: String(n),
  numberSort: n,
  pagesCount: 10,
  ...(n <= 2 ? { progress: { page: 10, completed: true } } : {}),
}));
const isRead = (chapter: Chapter) => chapter.progress?.completed === true;

describe("unreadChapters", () => {
  test("next N unread from the start of the series", () => {
    expect(
      unreadChapters(chapters, isRead, { limit: 2 }).map((c) => c.id),
    ).toEqual(["B3", "B4"]);
  });

  test("next N unread after the chapter being read", () => {
    expect(
      unreadChapters(chapters, isRead, { afterBookId: "B4", limit: 5 }).map(
        (c) => c.id,
      ),
    ).toEqual(["B5", "B6"]);
  });

  test("Next N starts at the chapter Read opens, not at the first one skipped", () => {
    const from = (bookId: string | undefined, read = isRead) =>
      nextUnread(chapters, read, bookId, 2).map((c) => c.id);
    expect(from("B5")).toEqual(["B5", "B6"]);
    expect(from(undefined)).toEqual(["B3", "B4"]);
    // Caught up at the end: what was skipped.
    expect(from("B6", (c) => isRead(c) || c.id === "B6")).toEqual(["B3", "B4"]);
  });

  test("all unread", () => {
    expect(unreadChapters(chapters, isRead).map((c) => c.id)).toEqual([
      "B3",
      "B4",
      "B5",
      "B6",
    ]);
  });
});

describe("notYetDownloaded", () => {
  const queuedAt = "2026-12-01T10:00:00.000Z";
  const copy = {
    pagesCount: 10,
    sizeBytes: 1,
    downloadedAt: queuedAt,
  };
  const records: Record<string, Partial<DownloadRecord>> = {
    B1: { copy },
    B2: { copy, stale: true },
    B3: { job: { state: "queued", queuedAt } },
    B4: { job: { state: "failed", reason: "gone", queuedAt } },
  };

  test("leaves out current copies and chapters on their way; keeps failed and stale ones", () => {
    expect(
      notYetDownloaded(
        chapters,
        (bookId) => records[bookId] as DownloadRecord | undefined,
      ).map((c) => c.id),
    ).toEqual(["B2", "B4", "B5", "B6"]);
  });
});

describe("formatBytes", () => {
  test("reads like a size", () => {
    expect(formatBytes(0)).toBe("0 KB");
    expect(formatBytes(820 * 1024)).toBe("820 KB");
    expect(formatBytes(48.4 * 1024 * 1024)).toBe("48 MB");
    expect(formatBytes(1.25 * 1024 ** 3)).toBe("1.3 GB");
  });
});

describe("chapter files", () => {
  test("pages are numbered 0001… and keep the server's media type", () => {
    expect(
      pageFileName({ number: 7, mediaType: "image/webp", fileName: "x.png" }),
    ).toBe("0007.webp");
    expect(
      pageFileName({ number: 12, mediaType: "", fileName: "012.PNG" }),
    ).toBe("0012.png");
    expect(pageFileName({ number: 1, mediaType: "", fileName: "" })).toBe(
      "0001.img",
    );
  });

  test("only image signatures count as a page", () => {
    const bytes = (...values: number[]) => Uint8Array.from(values);
    const text = (value: string) =>
      Uint8Array.from([...value].map((char) => char.charCodeAt(0)));
    expect(looksLikeImage(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe(true);
    expect(
      looksLikeImage(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)),
    ).toBe(true);
    expect(looksLikeImage(text("RIFF\u0000\u0000\u0000\u0000WEBP"))).toBe(true);
    expect(looksLikeImage(text("<!DOCTYPE html>"))).toBe(false);
    expect(looksLikeImage(text('{"error":1}'))).toBe(false);
    expect(looksLikeImage(bytes())).toBe(false);
  });

  test("the manifest round-trips to the reader's page list", () => {
    const pages = [
      {
        number: 1,
        fileName: "001.jpg",
        mediaType: "image/jpeg",
        width: 800,
        height: 2400,
      },
      { number: 2, fileName: "002.jpg", mediaType: "image/jpeg" },
    ];
    const manifest = buildManifest(
      {
        bookId: "B1",
        seriesId: "S1",
        seriesTitle: "A Title",
        number: "1",
        numberSort: 1,
        pagesCount: 2,
        downloadedAt: "2026-12-01T10:00:00.000Z",
      },
      pages,
      (file) => (file === "0001.jpg" ? 500 : 700),
    );
    expect(manifest.sizeBytes).toBe(1_200);
    expect(manifest.pages[0]).toEqual({
      n: 1,
      file: "0001.jpg",
      fileName: "001.jpg",
      mediaType: "image/jpeg",
      width: 800,
      height: 2400,
      bytes: 500,
    });
    expect(manifestPages(manifest)).toEqual(pages);
  });
});
