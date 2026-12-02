import { Limiter } from "./limiter";

const deferred = () => {
  let resolve = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

describe("Limiter priorities", () => {
  test("reader requests (high, then normal) go before waiting downloads (low)", async () => {
    const limiter = new Limiter(1);
    const order: string[] = [];
    const blocker = deferred();
    const first = limiter.run(() => blocker.promise);

    const queued = [
      limiter.run(async () => void order.push("download-1"), {
        priority: "low",
      }),
      limiter.run(async () => void order.push("download-2"), {
        priority: "low",
      }),
      limiter.run(async () => void order.push("prefetch"), {
        priority: "normal",
      }),
      limiter.run(async () => void order.push("page on screen"), {
        priority: "high",
      }),
    ];
    expect(limiter.waiting).toBe(4);
    blocker.resolve();
    await Promise.all([first, ...queued]);
    expect(order).toEqual([
      "page on screen",
      "prefetch",
      "download-1",
      "download-2",
    ]);
  });
});
