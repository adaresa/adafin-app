import type { Chapter } from "@/features/manhwa/api/chapters";
import {
  DownloadIndex,
  type DownloadRecord,
  downloadStatus,
  memoryIndexStore,
  offlineChapters,
  ownerKey,
  persistentIndexStore,
  reconcileRecord,
  seriesDownloads,
} from "./downloadIndex";

const READER = ownerKey("server-1", "user-reader");
const ROOT = ownerKey("server-1", "user-root");

const record = (
  owner: string,
  bookId: string,
  overrides: Partial<DownloadRecord> = {},
): DownloadRecord => ({
  owner,
  bookId,
  seriesId: "SERIES1",
  seriesTitle: "A Title",
  number: bookId.replace(/\D/g, ""),
  numberSort: Number(bookId.replace(/\D/g, "")),
  pagesCount: 3,
  version: "v1",
  copy: {
    pagesCount: 3,
    version: "v1",
    sizeBytes: 300,
    downloadedAt: "2026-12-01T10:00:00.000Z",
  },
  ...overrides,
});

describe("DownloadIndex: one account's downloads", () => {
  test("shows only the signed-in account's chapters, and none while signed out", () => {
    const index = new DownloadIndex(
      memoryIndexStore([record(READER, "BOOK1"), record(ROOT, "BOOK2")]),
    );
    expect(index.forOwner(READER).map((entry) => entry.bookId)).toEqual([
      "BOOK1",
    ]);
    expect(index.get(ROOT, "BOOK1")).toBeUndefined();
    expect(index.forOwner(undefined)).toEqual([]);
    expect(index.othersThan(READER).map((entry) => entry.owner)).toEqual([
      ROOT,
    ]);
  });

  test("the same book downloaded by two accounts is two separate records", () => {
    const index = new DownloadIndex(memoryIndexStore());
    index.update(READER, "BOOK1", () => record(READER, "BOOK1"));
    index.update(ROOT, "BOOK1", () => record(ROOT, "BOOK1", { number: "9" }));
    index.remove(ROOT, "BOOK1");
    expect(index.get(READER, "BOOK1")?.number).toBe("1");
    expect(index.get(ROOT, "BOOK1")).toBeUndefined();
  });

  test("survives a restart through its store, and tells subscribers about changes", () => {
    const values = new Map<string, string>();
    const storage = {
      getString: (key: string) => values.get(key),
      set: (key: string, value: string) => {
        values.set(key, value);
      },
      remove: (key: string) => {
        values.delete(key);
      },
    };
    const first = new DownloadIndex(persistentIndexStore(storage, "k"));
    const listener = jest.fn();
    first.subscribe(listener);
    first.update(READER, "BOOK1", () => record(READER, "BOOK1"));
    expect(listener).toHaveBeenCalledTimes(1);

    const second = new DownloadIndex(persistentIndexStore(storage, "k"));
    expect(second.get(READER, "BOOK1")?.copy?.sizeBytes).toBe(300);
    second.remove(READER, "BOOK1");
    expect(values.has("k")).toBe(false);
  });

  test("a record with neither a job nor a copy is dropped", () => {
    const index = new DownloadIndex(
      memoryIndexStore([record(READER, "BOOK1")]),
    );
    index.update(READER, "BOOK1", (current) =>
      current ? { ...current, copy: undefined } : current,
    );
    expect(index.get(READER, "BOOK1")).toBeUndefined();
  });
});

describe("downloadStatus", () => {
  test("reads the job first, then the copy", () => {
    const queuedAt = "2026-12-01T10:00:00.000Z";
    expect(downloadStatus(undefined)).toBe("none");
    expect(
      downloadStatus(
        record(READER, "B1", {
          copy: undefined,
          job: { state: "queued", queuedAt },
        }),
      ),
    ).toBe("queued");
    expect(
      downloadStatus(
        record(READER, "B1", {
          copy: undefined,
          job: { state: "failed", reason: "gone", queuedAt },
        }),
      ),
    ).toBe("failed");
    expect(downloadStatus(record(READER, "B1"))).toBe("complete");
    expect(downloadStatus(record(READER, "B1", { stale: true }))).toBe("stale");
    // A failed re-download of a stale chapter still has its old copy.
    expect(
      downloadStatus(
        record(READER, "B1", {
          stale: true,
          job: { state: "failed", reason: "unavailable", queuedAt },
        }),
      ),
    ).toBe("stale");
  });
});

describe("reconcileRecord", () => {
  const chapter = (overrides: Partial<Chapter> = {}): Chapter => ({
    id: "BOOK1",
    number: "1",
    numberSort: 1,
    pagesCount: 3,
    version: "v1",
    ...overrides,
  });

  test("marks the copy stale when the chapter's version changed", () => {
    expect(
      reconcileRecord(record(ROOT, "BOOK1"), chapter())?.stale ?? false,
    ).toBe(false);
    const next = reconcileRecord(
      record(ROOT, "BOOK1"),
      chapter({ version: "v2", pagesCount: 4 }),
    );
    expect(next?.stale).toBe(true);
    expect(next?.version).toBe("v2");
    expect(next?.pagesCount).toBe(4);
    // The copy describes what is on disk, not the server.
    expect(next?.copy?.version).toBe("v1");
  });

  test("a chapter list without page counts keeps the count already known", () => {
    const next = reconcileRecord(
      record(ROOT, "BOOK1"),
      chapter({ pagesCount: 0, number: "1.5" }),
    );
    expect(next?.pagesCount).toBe(3);
  });

  test("keeps the server's progress for offline display, and changes nothing when nothing changed", () => {
    const progress = {
      page: 3,
      completed: true,
      readDate: "2026-12-01T11:00:00.000Z",
    };
    const next = reconcileRecord(
      record(READER, "BOOK1"),
      chapter({ progress }),
    );
    expect(next?.serverProgress).toEqual(progress);
    expect(next?.stale).toBe(false);
    expect(reconcileRecord(next as DownloadRecord, chapter({ progress }))).toBe(
      undefined,
    );
  });
});

describe("offline views", () => {
  test("offlineChapters lists a series' downloaded chapters in reading order", () => {
    const records = [
      record(READER, "BOOK3"),
      record(READER, "BOOK1"),
      record(READER, "BOOK2", {
        copy: undefined,
        job: { state: "queued", queuedAt: "2026-12-01T10:00:00.000Z" },
      }),
      record(READER, "BOOK7", { seriesId: "OTHER" }),
    ];
    expect(
      offlineChapters(records, "SERIES1").map((entry) => entry.id),
    ).toEqual(["BOOK1", "BOOK3"]);
  });

  test("seriesDownloads sums chapters and space per title", () => {
    const records = [
      record(READER, "BOOK1"),
      record(READER, "BOOK2"),
      record(READER, "BOOK7", { seriesId: "OTHER", seriesTitle: "Another" }),
    ];
    expect(seriesDownloads(records)).toEqual([
      {
        seriesId: "SERIES1",
        title: "A Title",
        downloaded: 2,
        pending: 0,
        sizeBytes: 600,
      },
      {
        seriesId: "OTHER",
        title: "Another",
        downloaded: 1,
        pending: 0,
        sizeBytes: 300,
      },
    ]);
  });
});
