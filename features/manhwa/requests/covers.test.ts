import { LimiterAbortError } from "@/features/manhwa/session/limiter";
import { manhwaLimiter } from "@/features/manhwa/session/state";
import { admitRequestCover } from "./covers";

/** A load that runs until the test lets it finish. */
const held = () => {
  let finish: () => void = () => {};
  const done = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const load = jest.fn(() => done);
  return { load, finish };
};

test("a results list's covers leave request slots free for the next poll", async () => {
  manhwaLimiter.setLimit(4);
  const covers = Array.from({ length: 12 }, held);
  const asked = covers.map(({ load }) => admitRequestCover(load));
  await Promise.resolve();

  const poll = jest.fn(async () => "items");
  await expect(manhwaLimiter.run(poll)).resolves.toBe("items");
  expect(covers.filter(({ load }) => load.mock.calls.length)).toHaveLength(2);

  for (const { finish } of covers) finish();
  await Promise.all(asked);
  expect(covers.every(({ load }) => load.mock.calls.length === 1)).toBe(true);
});

test("a cover no card shows any more gives up its place", async () => {
  const running = [held(), held()];
  const first = running.map(({ load }) => admitRequestCover(load));
  const gone = held();
  const drop = new AbortController();
  const waiting = admitRequestCover(gone.load, drop.signal);

  drop.abort();
  await expect(waiting).rejects.toBeInstanceOf(LimiterAbortError);
  expect(gone.load).not.toHaveBeenCalled();

  for (const { finish } of running) finish();
  await Promise.all(first);
});
