import {
  classifyProgressResult,
  memoryProgressStore,
  type ProgressEntry,
  ProgressQueue,
  type ProgressSendResult,
  persistentProgressStore,
  progressionBody,
  progressionUrl,
} from "./progressQueue";

const SCOPE = { serverKey: "https://media.example.com", userId: "user-1" };

const entry = (overrides: Partial<ProgressEntry> = {}): ProgressEntry => ({
  ...SCOPE,
  bookId: "BOOK1",
  seriesId: "SERIES1",
  position: 10,
  pagesCount: 120,
  modified: "2026-12-01T10:00:00.000Z",
  href: "010.jpg",
  mediaType: "image/jpeg",
  ...overrides,
});

const answering =
  (...results: ProgressSendResult[]) =>
  (sent: ProgressEntry[]) =>
  async (item: ProgressEntry): Promise<ProgressSendResult> => {
    sent.push(item);
    return results.shift() ?? { kind: "status", status: 204 };
  };

describe("ProgressQueue.enqueue", () => {
  test("keeps one entry per book: a newer read replaces the queued one", () => {
    const queue = new ProgressQueue(memoryProgressStore());
    expect(queue.enqueue(entry())).toBe(true);
    expect(
      queue.enqueue(
        entry({ position: 30, modified: "2026-12-01T10:05:00.000Z" }),
      ),
    ).toBe(true);
    expect(queue.pending()).toEqual([
      entry({ position: 30, modified: "2026-12-01T10:05:00.000Z" }),
    ]);
  });

  test("ignores an older or equally old read of a queued book", () => {
    const queue = new ProgressQueue(memoryProgressStore());
    queue.enqueue(
      entry({ position: 30, modified: "2026-12-01T10:05:00.000Z" }),
    );
    expect(
      queue.enqueue(
        entry({ position: 5, modified: "2026-12-01T10:00:00.000Z" }),
      ),
    ).toBe(false);
    expect(
      queue.enqueue(
        entry({ position: 6, modified: "2026-12-01T10:05:00.000Z" }),
      ),
    ).toBe(false);
    expect(queue.latest(SCOPE, "BOOK1")?.position).toBe(30);
  });

  test("keeps the same book apart for different accounts", () => {
    const queue = new ProgressQueue(memoryProgressStore());
    queue.enqueue(entry());
    queue.enqueue(entry({ userId: "user-2" }));
    expect(queue.pending()).toHaveLength(2);
    expect(queue.latest({ ...SCOPE, userId: "user-2" }, "BOOK1")).toBeDefined();
  });
});

describe("ProgressQueue.flush", () => {
  test("sends the oldest read first and empties the queue on 204", async () => {
    const queue = new ProgressQueue(memoryProgressStore());
    queue.enqueue(entry({ bookId: "B", modified: "2026-12-01T10:02:00.000Z" }));
    queue.enqueue(entry({ bookId: "A", modified: "2026-12-01T10:01:00.000Z" }));
    queue.enqueue(entry({ bookId: "C", modified: "2026-12-01T10:03:00.000Z" }));
    const sent: ProgressEntry[] = [];

    const result = await queue.flush(SCOPE, answering()(sent));

    expect(sent.map((item) => item.bookId)).toEqual(["A", "B", "C"]);
    expect(result).toEqual({ settled: 3 });
    expect(queue.pending()).toEqual([]);
  });

  test("drops a write the server answers 409, because its copy is newer", async () => {
    const queue = new ProgressQueue(memoryProgressStore());
    queue.enqueue(entry({ bookId: "STALE" }));
    queue.enqueue(
      entry({ bookId: "FRESH", modified: "2026-12-01T10:01:00.000Z" }),
    );
    const settled: [string, string][] = [];

    const result = await queue.flush(
      SCOPE,
      answering({ kind: "status", status: 409 })([]),
      (item, outcome) => settled.push([item.bookId, outcome]),
    );

    expect(settled).toEqual([
      ["STALE", "conflict"],
      ["FRESH", "saved"],
    ]);
    expect(result.blocked).toBeUndefined();
    expect(queue.pending()).toEqual([]);
  });

  test.each([
    [400, "rejected"],
    [404, "gone"],
    [403, "forbidden"],
  ] as const)("drops a write answered %i as %s", async (status, outcome) => {
    const queue = new ProgressQueue(memoryProgressStore());
    queue.enqueue(entry());
    const seen: string[] = [];
    await queue.flush(
      SCOPE,
      answering({ kind: "status", status })([]),
      (_item, result) => seen.push(result),
    );
    expect(seen).toEqual([outcome]);
    expect(queue.pending()).toEqual([]);
  });

  test("keeps the write and stops on a temporary failure, with Retry-After", async () => {
    const queue = new ProgressQueue(memoryProgressStore());
    queue.enqueue(entry({ bookId: "A" }));
    queue.enqueue(entry({ bookId: "B", modified: "2026-12-01T10:01:00.000Z" }));
    const sent: ProgressEntry[] = [];

    const result = await queue.flush(
      SCOPE,
      answering({ kind: "unavailable", retryAfterMs: 2_000 })(sent),
    );

    // B waits behind A: progress is sent in the order it was read.
    expect(sent.map((item) => item.bookId)).toEqual(["A"]);
    expect(result).toEqual({ settled: 0, blocked: { retryAfterMs: 2_000 } });
    expect(queue.pending().map((item) => item.bookId)).toEqual(["A", "B"]);
  });

  test.each<ProgressSendResult>([
    { kind: "no_session" },
    { kind: "status", status: 401 },
    { kind: "status", status: 500 },
    { kind: "status", status: 429 },
  ])("keeps the write for %j", async (answer) => {
    const queue = new ProgressQueue(memoryProgressStore());
    queue.enqueue(entry());
    const result = await queue.flush(SCOPE, answering(answer)([]));
    expect(result.blocked).toBeDefined();
    expect(queue.pending()).toHaveLength(1);
  });

  test("keeps the write when sending throws", async () => {
    const queue = new ProgressQueue(memoryProgressStore());
    queue.enqueue(entry());
    const result = await queue.flush(SCOPE, async () => {
      throw new Error("boom");
    });
    expect(result.blocked).toEqual({ retryAfterMs: undefined });
    expect(queue.pending()).toHaveLength(1);
  });

  test("a newer read queued while the older one is in flight survives and is sent next", async () => {
    const queue = new ProgressQueue(memoryProgressStore());
    queue.enqueue(entry({ position: 10 }));
    const sent: number[] = [];
    let release: () => void = () => {};

    const flushing = queue.flush(SCOPE, async (item) => {
      sent.push(item.position);
      if (sent.length === 1) {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      }
      return { kind: "status", status: 204 };
    });
    await Promise.resolve();
    queue.enqueue(
      entry({ position: 40, modified: "2026-12-01T10:05:00.000Z" }),
    );
    release();
    await flushing;

    expect(sent).toEqual([10, 40]);
    expect(queue.pending()).toEqual([]);
  });

  test("a flush during a flush joins it, and the pass picks up the new entry", async () => {
    const queue = new ProgressQueue(memoryProgressStore());
    queue.enqueue(entry({ bookId: "A" }));
    const sent: string[] = [];
    let release: () => void = () => {};
    const send = async (item: ProgressEntry): Promise<ProgressSendResult> => {
      sent.push(item.bookId);
      if (item.bookId === "A") {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      }
      return { kind: "status", status: 204 };
    };

    const first = queue.flush(SCOPE, send);
    await Promise.resolve();
    queue.enqueue(entry({ bookId: "B", modified: "2026-12-01T10:01:00.000Z" }));
    const second = queue.flush(SCOPE, send);
    expect(second).toBe(first);
    release();
    await first;

    expect(sent).toEqual(["A", "B"]);
  });

  test("leaves other accounts' reads queued", async () => {
    const queue = new ProgressQueue(memoryProgressStore());
    queue.enqueue(entry({ userId: "user-2" }));
    queue.enqueue(entry({ bookId: "MINE" }));
    const sent: ProgressEntry[] = [];
    await queue.flush(SCOPE, answering()(sent));
    expect(sent.map((item) => item.bookId)).toEqual(["MINE"]);
    expect(queue.pending().map((item) => item.userId)).toEqual(["user-2"]);
  });
});

describe("classifyProgressResult", () => {
  test("any other 4xx is definite: sending it again would get it again", () => {
    expect(classifyProgressResult({ kind: "status", status: 422 })).toBe(
      "rejected",
    );
  });
});

describe("progressionBody", () => {
  test("is the R2 progression the server checks, the last page marking the chapter read", () => {
    expect(
      progressionBody(entry({ position: 120 }), {
        id: "device-1",
        name: "AdaFin",
      }),
    ).toEqual({
      modified: "2026-12-01T10:00:00.000Z",
      device: { id: "device-1", name: "AdaFin" },
      locator: {
        href: "010.jpg",
        type: "image/jpeg",
        locations: { position: 120 },
      },
    });
  });

  test("progressionUrl escapes the book id", () => {
    expect(progressionUrl("https://m.example.com/manhwa/api/v1", "A/B")).toBe(
      "https://m.example.com/manhwa/api/v1/books/A%2FB/progression",
    );
  });
});

describe("persistentProgressStore (the queue on disk)", () => {
  const disk = () => {
    const values = new Map<string, string>();
    return {
      values,
      getString: (key: string) => values.get(key),
      set: (key: string, value: string) => {
        values.set(key, value);
      },
      remove: (key: string) => {
        values.delete(key);
      },
    };
  };
  const KEY = "adafin.manhwa.progress.v1";

  test("an offline read survives the app being killed and is sent at the next launch", async () => {
    const storage = disk();
    const before = new ProgressQueue(persistentProgressStore(storage, KEY));
    before.enqueue(entry({ position: 40 }));

    // A new process: nothing in memory, the same disk.
    const after = new ProgressQueue(persistentProgressStore(storage, KEY));
    expect(after.latest(SCOPE, "BOOK1")?.position).toBe(40);
    const sent: ProgressEntry[] = [];
    await after.flush(SCOPE, answering()(sent));
    expect(sent.map((item) => item.position)).toEqual([40]);
    expect(storage.values.has(KEY)).toBe(false);
  });

  test("keeps reads oldest first across a restart, and drops a 409 for good", async () => {
    const storage = disk();
    const before = new ProgressQueue(persistentProgressStore(storage, KEY));
    before.enqueue(
      entry({ bookId: "NEWER", modified: "2026-12-01T10:05:00.000Z" }),
    );
    before.enqueue(
      entry({ bookId: "OLDER", modified: "2026-12-01T09:00:00.000Z" }),
    );

    const after = new ProgressQueue(persistentProgressStore(storage, KEY));
    const sent: ProgressEntry[] = [];
    const result = await after.flush(
      SCOPE,
      answering({ kind: "status", status: 409 })(sent),
    );
    expect(sent.map((item) => item.bookId)).toEqual(["OLDER", "NEWER"]);
    expect(result).toEqual({ settled: 2 });

    // The stale read is not sent again after another restart.
    const later = new ProgressQueue(persistentProgressStore(storage, KEY));
    expect(later.pending()).toEqual([]);
  });

  test("an outage keeps the read on disk for the next attempt", async () => {
    const storage = disk();
    const queue = new ProgressQueue(persistentProgressStore(storage, KEY));
    queue.enqueue(entry());
    const result = await queue.flush(
      SCOPE,
      answering({ kind: "unavailable", retryAfterMs: 2_000 })([]),
    );
    expect(result.blocked).toEqual({ retryAfterMs: 2_000 });
    const after = new ProgressQueue(persistentProgressStore(storage, KEY));
    expect(after.pending()).toEqual([entry()]);
  });

  test("skips unreadable entries instead of losing the whole queue", () => {
    const storage = disk();
    storage.set(KEY, JSON.stringify([{ nonsense: true }, entry()]));
    expect(persistentProgressStore(storage, KEY).load()).toEqual([entry()]);
    storage.set(KEY, "not json");
    expect(persistentProgressStore(storage, KEY).load()).toEqual([]);
  });
});
