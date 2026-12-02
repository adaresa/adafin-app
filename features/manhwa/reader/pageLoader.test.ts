import { Limiter } from "@/features/manhwa/session/limiter";
import { PageLoader } from "./pageLoader";

/** A fetch whose calls stay pending until the test settles them. */
const controlledFetch = () => {
  const calls: { url: string; settle: (ok: boolean) => void }[] = [];
  const fetchToCache = (url: string) =>
    new Promise<boolean>((resolve) => {
      calls.push({ url, settle: resolve });
    });
  return { calls, fetchToCache };
};

const flushPromises = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

describe("PageLoader", () => {
  test("never runs more fetches than the server's budget", async () => {
    const limiter = new Limiter(2);
    const { calls, fetchToCache } = controlledFetch();
    const loader = new PageLoader(limiter, fetchToCache);

    for (const page of [1, 2, 3, 4]) void loader.load(`p${page}`);
    await flushPromises();
    expect(calls.map((call) => call.url)).toEqual(["p1", "p2"]);

    calls[0].settle(true);
    await flushPromises();
    expect(calls.map((call) => call.url)).toEqual(["p1", "p2", "p3"]);
  });

  test("the page on screen skips ahead of waiting prefetches", async () => {
    const limiter = new Limiter(1);
    const { calls, fetchToCache } = controlledFetch();
    const loader = new PageLoader(limiter, fetchToCache);

    void loader.load("p1");
    void loader.load("p2");
    void loader.load("p3");
    void loader.load("p9", "high");
    await flushPromises();
    calls[0].settle(true);
    await flushPromises();

    expect(calls.map((call) => call.url)).toEqual(["p1", "p9"]);
  });

  test("a page asked for while its prefetch waits is fetched once, at high priority", async () => {
    const limiter = new Limiter(1);
    const { calls, fetchToCache } = controlledFetch();
    const loader = new PageLoader(limiter, fetchToCache);

    void loader.load("p1");
    const prefetch = loader.load("p2");
    void loader.load("p3");
    const visible = loader.load("p3", "high");
    await flushPromises();
    calls[0].settle(true);
    await flushPromises();
    expect(calls.map((call) => call.url)).toEqual(["p1", "p3"]);
    calls[1].settle(true);
    await expect(visible).resolves.toBe("cached");
    await flushPromises();
    calls[2].settle(true);
    await expect(prefetch).resolves.toBe("cached");
    // p3 was not fetched a second time for the dropped prefetch.
    expect(calls.map((call) => call.url)).toEqual(["p1", "p3", "p2"]);
  });

  test("shares a fetch between asks and remembers a cached page", async () => {
    const limiter = new Limiter(4);
    const { calls, fetchToCache } = controlledFetch();
    const loader = new PageLoader(limiter, fetchToCache);

    const first = loader.load("p1");
    const second = loader.load("p1", "high");
    await flushPromises();
    calls[0].settle(true);
    await expect(first).resolves.toBe("cached");
    await expect(second).resolves.toBe("cached");
    await expect(loader.load("p1")).resolves.toBe("cached");
    expect(calls).toHaveLength(1);
    expect(loader.isCached("p1")).toBe(true);
  });

  test("a prefetch leaves a failed page alone; the page's own retry fetches it again", async () => {
    const limiter = new Limiter(4);
    const { calls, fetchToCache } = controlledFetch();
    const loader = new PageLoader(limiter, fetchToCache);

    const failed = loader.load("p1", "high");
    await flushPromises();
    calls[0].settle(false);
    await expect(failed).resolves.toBe("failed");

    await expect(loader.load("p1")).resolves.toBe("failed");
    expect(calls).toHaveLength(1);

    const retry = loader.load("p1", "high");
    await flushPromises();
    calls[1].settle(true);
    await expect(retry).resolves.toBe("cached");
  });

  test("forget makes the next ask fetch again", async () => {
    const limiter = new Limiter(4);
    const { calls, fetchToCache } = controlledFetch();
    const loader = new PageLoader(limiter, fetchToCache);
    const first = loader.load("p1");
    await flushPromises();
    calls[0].settle(true);
    await first;
    loader.forget("p1");
    void loader.load("p1");
    await flushPromises();
    expect(calls).toHaveLength(2);
  });

  test("a page dropped in the background is fetched again when asked, unlike a failed one", async () => {
    const limiter = new Limiter(1);
    const { calls, fetchToCache } = controlledFetch();
    const loader = new PageLoader(limiter, fetchToCache);

    void loader.load("p1");
    const waiting = loader.load("p2");
    await flushPromises();
    loader.cancelWaiting();
    await expect(waiting).resolves.toBe("dropped");

    calls[0].settle(true);
    const again = loader.load("p2");
    await flushPromises();
    calls[1].settle(true);
    await expect(again).resolves.toBe("cached");
    expect(calls.map((call) => call.url)).toEqual(["p1", "p2"]);
  });

  test("closing drops every fetch still waiting, and later asks fail at once", async () => {
    const limiter = new Limiter(1);
    const { calls, fetchToCache } = controlledFetch();
    const loader = new PageLoader(limiter, fetchToCache);

    void loader.load("p1");
    const waiting = loader.load("p2");
    await flushPromises();
    loader.close();
    await expect(waiting).resolves.toBe("dropped");
    expect(limiter.waiting).toBe(0);
    await expect(loader.load("p3", "high")).resolves.toBe("dropped");

    calls[0].settle(true);
    await flushPromises();
    expect(calls.map((call) => call.url)).toEqual(["p1"]);
  });
});

describe("Limiter priorities", () => {
  test("high tasks keep their own order, ahead of normal ones", async () => {
    const limiter = new Limiter(1);
    const order: string[] = [];
    let release: () => void = () => {};
    const blocker = limiter.run(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const tasks = [
      limiter.run(async () => void order.push("n1")),
      limiter.run(async () => void order.push("h1"), { priority: "high" }),
      limiter.run(async () => void order.push("n2")),
      limiter.run(async () => void order.push("h2"), { priority: "high" }),
    ];
    release();
    await Promise.all([blocker, ...tasks]);
    expect(order).toEqual(["h1", "h2", "n1", "n2"]);
  });

  test("an aborted wait never runs and frees its place", async () => {
    const limiter = new Limiter(1);
    let release: () => void = () => {};
    const blocker = limiter.run(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const controller = new AbortController();
    const ran = jest.fn(async () => {});
    const aborted = limiter.run(ran, { signal: controller.signal });
    controller.abort();
    await expect(aborted).rejects.toThrow("Dropped before it started");
    release();
    await blocker;
    await expect(limiter.run(async () => "next")).resolves.toBe("next");
    expect(ran).not.toHaveBeenCalled();
  });
});
