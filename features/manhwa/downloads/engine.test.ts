import { MANHWA_PAGE_RETRY_DELAYS_MS } from "@/constants/Manhwa";
import type { ReaderPage } from "@/features/manhwa/reader/pages";
import {
  DownloadIndex,
  type DownloadRecord,
  memoryIndexStore,
} from "./downloadIndex";
import {
  type Blocker,
  classifyStatus,
  DownloadEngine,
  downloadErrorStatus,
  type EngineDeps,
} from "./engine";
import type { ChapterManifest } from "./manifest";

const OWNER = "server-1|user-1";
const NOW = new Date("2026-12-01T10:00:00.000Z");

const pagesOf = (count: number): ReaderPage[] =>
  Array.from({ length: count }, (_, index) => ({
    number: index + 1,
    fileName: `${index + 1}.jpg`,
    mediaType: "image/jpeg",
    sizeBytes: 1_000,
  }));

/** A chapter's tiles at one version, two to its first page. */
const tilesOf = (version: string): ReaderPage[] =>
  [1, 1, 2].map((page, index) => ({
    number: index + 1,
    page,
    version,
    fileName: "",
    mediaType: "image/jpeg",
    width: 720,
    height: 1600,
  }));

const chapter = (
  bookId: string,
  overrides: Partial<DownloadRecord> = {},
): Omit<DownloadRecord, "owner"> => ({
  bookId,
  seriesId: "SERIES1",
  seriesTitle: "A Title",
  number: bookId.replace(/\D/g, "") || "1",
  numberSort: Number(bookId.replace(/\D/g, "")) || 1,
  pagesCount: 3,
  ...overrides,
});

class DownloadError extends Error {}

/** Expo's rejection text for a non-2xx answer, on iOS and Android. */
const httpError = (status: number) =>
  new DownloadError(`Unable to download file: response has status ${status}`);

interface Harness {
  engine: DownloadEngine;
  index: DownloadIndex;
  /** Files in partial folders, by `book/file`. */
  partial: Map<string, number>;
  committed: Map<string, ChapterManifest>;
  downloads: string[];
  sleeps: number[];
  removed: string[];
  setBlocker: (blocker: Blocker | undefined) => void;
  setFree: (bytes: number) => void;
  /** Resolves once the queue has nothing running. */
  idle: () => Promise<void>;
}

interface Options {
  pages?: Record<string, ReaderPage[]>;
  /** Decides each page request: throw to fail it. */
  onPage?: (url: string, attempt: number) => void | Promise<void>;
  onPages?: (bookId: string) => void;
  renew?: () => Promise<boolean>;
  invalid?: (uri: string) => boolean;
  records?: DownloadRecord[];
  concurrency?: number;
}

const harness = (options: Options = {}): Harness => {
  const index = new DownloadIndex(memoryIndexStore(options.records));
  const partial = new Map<string, number>();
  const committed = new Map<string, ChapterManifest>();
  const downloads: string[] = [];
  const sleeps: number[] = [];
  const removed: string[] = [];
  const attempts = new Map<string, number>();
  let blocker: Blocker | undefined;
  let free = 10 * 1024 ** 3;

  const deps: EngineDeps = {
    index,
    files: {
      hasPartialPage: (_owner, bookId, file) =>
        (partial.get(`${bookId}/${file}`) ?? 0) > 0,
      partialPageUri: (_owner, bookId, file) => `mem://${bookId}/${file}`,
      checkPage: async (uri) => {
        if (options.invalid?.(uri)) {
          partial.delete(uri.replace("mem://", ""));
          return false;
        }
        return true;
      },
      partialPageSize: (_owner, bookId, file) =>
        partial.get(`${bookId}/${file}`) ?? 0,
      commit: (_owner, bookId, manifest) => {
        for (const key of [...partial.keys()]) {
          if (key.startsWith(`${bookId}/`)) partial.delete(key);
        }
        committed.set(bookId, manifest);
      },
      remove: (_owner, bookId) => {
        removed.push(bookId);
        committed.delete(bookId);
        for (const key of [...partial.keys()]) {
          if (key.startsWith(`${bookId}/`)) partial.delete(key);
        }
      },
      removePartial: (_owner, bookId) => {
        for (const key of [...partial.keys()]) {
          if (key.startsWith(`${bookId}/`)) partial.delete(key);
        }
      },
      freeBytes: () => free,
    },
    owner: () => OWNER,
    blocker: () => blocker,
    fetchPages: async (bookId) => {
      options.onPages?.(bookId);
      return options.pages?.[bookId] ?? pagesOf(3);
    },
    downloadPage: async (url, uri, signal) => {
      const attempt = (attempts.get(url) ?? 0) + 1;
      attempts.set(url, attempt);
      downloads.push(url);
      await options.onPage?.(url, attempt);
      if (signal.aborted) throw new Error("Aborted");
      partial.set(uri.replace("mem://", ""), 100);
    },
    renewSession: options.renew ?? (async () => true),
    classifyPagesError: () => ({ kind: "retry" }),
    classifyPageError: (error) => classifyStatus(downloadErrorStatus(error)),
    pagesUrl: (bookId) => `https://m.example.com/books/${bookId}/pages`,
    pageUrl: (bookId, page) =>
      `https://m.example.com/books/${bookId}/pages/${page.number}`,
    concurrency: () => options.concurrency ?? 2,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    now: () => NOW,
  };
  const engine = new DownloadEngine(deps);
  const idle = async () => {
    // The pump runs on promises only; a few turns let it settle.
    for (let turn = 0; turn < 50; turn++) await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
    for (let turn = 0; turn < 50; turn++) await Promise.resolve();
  };
  return {
    engine,
    index,
    partial,
    committed,
    downloads,
    sleeps,
    removed,
    setBlocker: (value) => {
      blocker = value;
    },
    setFree: (bytes) => {
      free = bytes;
    },
    idle,
  };
};

describe("DownloadEngine", () => {
  test("downloads every page, then commits the chapter with its manifest", async () => {
    const h = harness();
    h.engine.enqueue(OWNER, [chapter("BOOK1")]);
    await h.idle();

    const record = h.index.get(OWNER, "BOOK1");
    expect(record?.job).toBeUndefined();
    expect(record?.copy).toEqual({
      pagesCount: 3,
      sizeBytes: 300,
      downloadedAt: NOW.toISOString(),
    });
    expect(h.committed.get("BOOK1")?.pages.map((page) => page.file)).toEqual([
      "0001.jpg",
      "0002.jpg",
      "0003.jpg",
    ]);
    expect(h.downloads).toHaveLength(3);
  });

  test("runs chapters one at a time, oldest queued first", async () => {
    const order: string[] = [];
    const h = harness({ onPages: (bookId) => order.push(bookId) });
    h.engine.enqueue(OWNER, [chapter("BOOK2"), chapter("BOOK1")]);
    await h.idle();
    expect(order).toEqual(["BOOK2", "BOOK1"]);
    expect(h.index.get(OWNER, "BOOK1")?.copy).toBeDefined();
    expect(h.index.get(OWNER, "BOOK2")?.copy).toBeDefined();
  });

  test("a resumed chapter skips the pages it already has", async () => {
    const h = harness();
    h.partial.set("BOOK1/0001.jpg", 100);
    h.partial.set("BOOK1/0002.jpg", 100);
    h.engine.enqueue(OWNER, [chapter("BOOK1")]);
    await h.idle();
    expect(h.downloads).toEqual(["https://m.example.com/books/BOOK1/pages/3"]);
    expect(h.index.get(OWNER, "BOOK1")?.copy?.pagesCount).toBe(3);
  });

  test("retries a network error or 5xx with the reader's backoff, then succeeds", async () => {
    const h = harness({
      onPage: (url, attempt) => {
        if (url.endsWith("/2") && attempt <= 2) {
          throw attempt === 1
            ? new DownloadError("The network connection was lost.")
            : httpError(503);
        }
      },
    });
    h.engine.enqueue(OWNER, [chapter("BOOK1")]);
    await h.idle();
    expect(h.sleeps).toEqual(MANHWA_PAGE_RETRY_DELAYS_MS.slice(0, 2));
    expect(h.index.get(OWNER, "BOOK1")?.copy).toBeDefined();
  });

  test("gives up after the retry budget and shows the chapter as failed, with Retry", async () => {
    const h = harness({
      onPage: (url) => {
        if (url.endsWith("/3")) throw httpError(502);
      },
      concurrency: 1,
    });
    h.engine.enqueue(OWNER, [chapter("BOOK1")]);
    await h.idle();
    expect(h.sleeps).toEqual([...MANHWA_PAGE_RETRY_DELAYS_MS]);
    expect(h.index.get(OWNER, "BOOK1")?.job).toEqual({
      state: "failed",
      reason: "unavailable",
      queuedAt: NOW.toISOString(),
    });
    // The pages it got stay for the retry.
    expect(h.partial.has("BOOK1/0001.jpg")).toBe(true);
  });

  test("403 and 404 fail the chapter with their reason, without retrying", async () => {
    const h = harness({
      onPage: (url) => {
        if (url.includes("BOOK1")) throw httpError(403);
        if (url.includes("BOOK2")) throw httpError(404);
      },
    });
    h.engine.enqueue(OWNER, [chapter("BOOK1"), chapter("BOOK2")]);
    await h.idle();
    expect(h.index.get(OWNER, "BOOK1")?.job?.reason).toBe("forbidden");
    expect(h.index.get(OWNER, "BOOK2")?.job?.reason).toBe("gone");
    expect(h.sleeps).toEqual([]);
  });

  test("a 401 renews the session once and goes on", async () => {
    const renew = jest.fn(async () => true);
    const h = harness({
      onPage: (url, attempt) => {
        if (url.endsWith("/1") && attempt === 1) throw httpError(401);
      },
      renew,
    });
    h.engine.enqueue(OWNER, [chapter("BOOK1")]);
    await h.idle();
    expect(renew).toHaveBeenCalledTimes(1);
    expect(h.index.get(OWNER, "BOOK1")?.copy).toBeDefined();
  });

  test("a page that is not an image is fetched again, and fails as invalid after the budget", async () => {
    const h = harness({
      invalid: (uri) => uri.endsWith("0002.jpg"),
      concurrency: 1,
    });
    h.engine.enqueue(OWNER, [chapter("BOOK1")]);
    await h.idle();
    expect(h.index.get(OWNER, "BOOK1")?.job?.reason).toBe("invalid");
    expect(h.index.get(OWNER, "BOOK1")?.copy).toBeUndefined();
  });

  test("refuses a chapter that does not fit with the 500 MB margin", async () => {
    const h = harness();
    h.setFree(500 * 1024 * 1024 + 2_000);
    h.engine.enqueue(OWNER, [chapter("BOOK1")]);
    await h.idle();
    expect(h.index.get(OWNER, "BOOK1")?.job?.reason).toBe("no_space");
    expect(h.downloads).toEqual([]);
  });

  test("waits while blocked and starts when kicked", async () => {
    const h = harness();
    h.setBlocker("wifi_only");
    h.engine.enqueue(OWNER, [chapter("BOOK1")]);
    await h.idle();
    expect(h.engine.blocker).toBe("wifi_only");
    expect(h.index.get(OWNER, "BOOK1")?.job?.state).toBe("queued");
    expect(h.downloads).toEqual([]);

    h.setBlocker(undefined);
    h.engine.kick();
    await h.idle();
    expect(h.engine.blocker).toBeUndefined();
    expect(h.index.get(OWNER, "BOOK1")?.copy).toBeDefined();
  });

  test("losing the network mid-chapter puts it back in the queue instead of failing it", async () => {
    let h: Harness;
    h = harness({
      onPage: (url) => {
        if (url.endsWith("/2")) {
          h.setBlocker("offline");
          throw new DownloadError(
            "The Internet connection appears to be offline.",
          );
        }
      },
      concurrency: 1,
    });
    h.engine.enqueue(OWNER, [chapter("BOOK1")]);
    await h.idle();
    expect(h.index.get(OWNER, "BOOK1")?.job?.state).toBe("queued");
    expect(h.sleeps).toEqual([]);
    expect(h.engine.blocker).toBe("offline");
  });

  test("remove cancels the running chapter and deletes its pages and record", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const h = harness({
      onPage: async (url) => {
        if (url.endsWith("/2")) await gate;
      },
      concurrency: 1,
    });
    h.engine.enqueue(OWNER, [chapter("BOOK1")]);
    await h.idle();
    expect(h.index.get(OWNER, "BOOK1")?.job?.state).toBe("downloading");
    expect(h.engine.progress(OWNER, "BOOK1")).toEqual({
      done: 1,
      total: 3,
      // The page list's sizes, for Downloads' speed (M12).
      bytes: { done: 1_000, total: 3_000 },
    });

    const removing = h.engine.remove(OWNER, "BOOK1");
    release();
    await removing;
    await h.idle();
    expect(h.index.get(OWNER, "BOOK1")).toBeUndefined();
    expect(h.removed).toContain("BOOK1");
    expect(h.committed.has("BOOK1")).toBe(false);
    expect(h.engine.progress(OWNER, "BOOK1")).toBeUndefined();
  });

  test("stop (pause all) returns the running chapter to the queue", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const h = harness({
      onPage: async (url) => {
        if (url.endsWith("/1")) await gate;
      },
      concurrency: 1,
    });
    h.engine.enqueue(OWNER, [chapter("BOOK1")]);
    await h.idle();
    h.setBlocker("paused");
    const stopping = h.engine.stop();
    release();
    await stopping;
    await h.idle();
    expect(h.index.get(OWNER, "BOOK1")?.job?.state).toBe("queued");
    expect(h.committed.has("BOOK1")).toBe(false);
  });

  test("pause holds one running chapter, keeps its pages, and the queue goes on; resume finishes it", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const h = harness({
      onPage: async (url) => {
        if (url.includes("BOOK1") && url.endsWith("/2")) await gate;
      },
      concurrency: 1,
    });
    h.engine.enqueue(OWNER, [chapter("BOOK1"), chapter("BOOK2")]);
    await h.idle();
    expect(h.index.get(OWNER, "BOOK1")?.job?.state).toBe("downloading");

    const pausing = h.engine.pause(OWNER, "BOOK1");
    release();
    await pausing;
    await h.idle();
    expect(h.index.get(OWNER, "BOOK1")?.job?.state).toBe("paused");
    expect([...h.partial.keys()].some((key) => key.startsWith("BOOK1/"))).toBe(
      true,
    );
    // The next chapter ran in the meantime; the held one did not.
    expect(h.committed.has("BOOK2")).toBe(true);
    expect(h.committed.has("BOOK1")).toBe(false);

    h.engine.resume(OWNER, "BOOK1");
    await h.idle();
    expect(h.index.get(OWNER, "BOOK1")?.job).toBeUndefined();
    expect(h.committed.has("BOOK1")).toBe(true);
    // Page 1 was not fetched twice.
    expect(
      h.downloads.filter((url) => url.endsWith("BOOK1/pages/1")),
    ).toHaveLength(1);
  });

  describe("tile versions", () => {
    /** BOOK1's tiles at `version`, held part-way after its first tile. */
    const heldPartWay = async (version: string) => {
      let release = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const pages: Record<string, ReaderPage[]> = { BOOK1: tilesOf(version) };
      const h = harness({
        pages,
        onPage: async (url) => {
          if (url.endsWith("/2")) await gate;
        },
        concurrency: 1,
      });
      h.engine.enqueue(OWNER, [chapter("BOOK1")]);
      await h.idle();
      const pausing = h.engine.pause(OWNER, "BOOK1");
      release();
      await pausing;
      await h.idle();
      expect(h.index.get(OWNER, "BOOK1")?.job).toMatchObject({
        state: "paused",
        version,
      });
      return { h, pages };
    };

    test("a held chapter resumed at the same version keeps the tiles it has", async () => {
      const { h } = await heldPartWay("v1");
      h.engine.resume(OWNER, "BOOK1");
      await h.idle();
      expect(
        h.downloads.filter((url) => url.endsWith("BOOK1/pages/1")),
      ).toHaveLength(1);
      expect(h.committed.get("BOOK1")?.chapterVersion).toBe("v1");
      expect(h.index.get(OWNER, "BOOK1")?.copy?.version).toBe("v1");
    });

    test("a held chapter whose file was replaced starts again, never mixing versions", async () => {
      const { h, pages } = await heldPartWay("v1");
      pages.BOOK1 = tilesOf("v2");
      h.engine.resume(OWNER, "BOOK1");
      await h.idle();
      // Tile 1 again: the one held was cut from the old file.
      expect(
        h.downloads.filter((url) => url.endsWith("BOOK1/pages/1")),
      ).toHaveLength(2);
      const manifest = h.committed.get("BOOK1");
      expect(manifest?.chapterVersion).toBe("v2");
      expect(manifest?.pagesCount).toBe(2);
      expect(h.index.get(OWNER, "BOOK1")?.copy).toMatchObject({
        version: "v2",
        pagesCount: 2,
      });
    });
  });

  test("a queued chapter held before it starts is passed by, and held across a relaunch", async () => {
    const h = harness({ concurrency: 1 });
    h.setBlocker("wifi_only");
    h.engine.enqueue(OWNER, [chapter("BOOK1"), chapter("BOOK2")]);
    await h.engine.pause(OWNER, "BOOK1");
    h.setBlocker(undefined);
    h.engine.kick();
    await h.idle();
    expect(h.index.get(OWNER, "BOOK1")?.job?.state).toBe("paused");
    expect(h.committed.has("BOOK2")).toBe(true);

    const relaunched = harness({ records: h.index.all() });
    relaunched.engine.kick();
    await relaunched.idle();
    expect(relaunched.index.get(OWNER, "BOOK1")?.job?.state).toBe("paused");

    relaunched.engine.resumeAll(OWNER);
    await relaunched.idle();
    expect(relaunched.committed.has("BOOK1")).toBe(true);
  });

  test("retry puts a failed chapter back in the queue", async () => {
    let fail = true;
    const h = harness({
      onPage: () => {
        if (fail) throw httpError(404);
      },
    });
    h.engine.enqueue(OWNER, [chapter("BOOK1")]);
    await h.idle();
    expect(h.index.get(OWNER, "BOOK1")?.job?.state).toBe("failed");

    fail = false;
    h.engine.retry(OWNER, "BOOK1");
    await h.idle();
    expect(h.index.get(OWNER, "BOOK1")?.job).toBeUndefined();
    expect(h.index.get(OWNER, "BOOK1")?.copy).toBeDefined();
  });

  test("a chapter killed mid-download is queued again at the next launch", async () => {
    const h = harness({
      records: [
        {
          owner: OWNER,
          ...chapter("BOOK1"),
          job: { state: "downloading", queuedAt: NOW.toISOString() },
        },
      ],
    });
    expect(h.index.get(OWNER, "BOOK1")?.job?.state).toBe("queued");
    h.engine.kick();
    await h.idle();
    expect(h.index.get(OWNER, "BOOK1")?.copy).toBeDefined();
  });

  test("leaves downloaded and queued chapters alone; a stale one downloads its new edition and keeps the old copy until then", async () => {
    const oldCopy = {
      pagesCount: 3,
      version: "old",
      sizeBytes: 300,
      downloadedAt: "2026-11-01T00:00:00.000Z",
    };
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const h = harness({
      records: [
        { owner: OWNER, ...chapter("BOOK1"), copy: oldCopy },
        {
          owner: OWNER,
          ...chapter("BOOK2", { version: "new" }),
          copy: oldCopy,
          stale: true,
        },
      ],
      pages: { BOOK2: tilesOf("new") },
      onPage: async () => {
        await gate;
      },
    });
    h.partial.set("BOOK2/0001.jpg", 100);
    expect(
      h.engine.enqueue(OWNER, [
        chapter("BOOK1"),
        chapter("BOOK2", { version: "new" }),
      ]),
    ).toBe(1);
    await h.idle();
    // Old pages of a partial download never mix into the new edition.
    expect(h.downloads).toContain("https://m.example.com/books/BOOK2/pages/1");
    expect(h.index.get(OWNER, "BOOK2")?.copy).toEqual(oldCopy);

    release();
    await h.idle();
    const record = h.index.get(OWNER, "BOOK2");
    expect(record?.stale).toBe(false);
    expect(record?.copy?.version).toBe("new");
  });

  test("only runs the signed-in account's queue", async () => {
    const h = harness({
      records: [
        {
          owner: "server-1|someone-else",
          ...chapter("BOOK9"),
          job: { state: "queued", queuedAt: NOW.toISOString() },
        },
      ],
    });
    h.engine.kick();
    await h.idle();
    expect(h.downloads).toEqual([]);
  });
});

describe("downloadErrorStatus", () => {
  test("reads the status from expo-file-system's rejections on both platforms", () => {
    expect(downloadErrorStatus(httpError(404))).toBe(404);
    expect(downloadErrorStatus(new Error("response has status: 503"))).toBe(
      503,
    );
    expect(downloadErrorStatus(new Error("HTTP 401"))).toBe(401);
    expect(downloadErrorStatus(new Error("timeout"))).toBeUndefined();
  });

  test("maps statuses to retry, renew or a reason", () => {
    expect(classifyStatus(undefined)).toEqual({ kind: "retry" });
    expect(classifyStatus(500)).toEqual({ kind: "retry" });
    expect(classifyStatus(401)).toEqual({ kind: "renew" });
    expect(classifyStatus(403)).toEqual({ kind: "fail", reason: "forbidden" });
    expect(classifyStatus(404)).toEqual({ kind: "fail", reason: "gone" });
    expect(classifyStatus(422)).toEqual({ kind: "fail", reason: "failed" });
  });
});
