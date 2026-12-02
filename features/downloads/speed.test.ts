import { SpeedMeter, secondsLeft } from "./speed";

const MB = 1024 * 1024;

describe("download speed", () => {
  test("is the bytes over the window, not the last event's jump", () => {
    const meter = new SpeedMeter(5_000);
    // 1 MB every 500 ms, with one late event carrying two at once.
    meter.sample("a", 0, 0);
    meter.sample("a", 1 * MB, 500);
    meter.sample("a", 2 * MB, 1_000);
    meter.sample("a", 4 * MB, 2_000);
    meter.sample("a", 5 * MB, 2_500);
    expect(meter.rate("a", 2_500)).toBeCloseTo(2 * MB);
  });

  test("forgets what fell out of the window, so a slowdown shows", () => {
    const meter = new SpeedMeter(5_000);
    for (let at = 0; at <= 5_000; at += 500) {
      meter.sample("a", (at / 500) * 2 * MB, at); // 4 MB/s
    }
    const fast = 20 * MB;
    for (let at = 5_500; at <= 11_000; at += 500) {
      meter.sample("a", fast + ((at - 5_000) / 500) * 0.5 * MB, at); // 1 MB/s
    }
    expect(meter.rate("a", 11_000)).toBeCloseTo(1 * MB, -4);
  });

  test("gives no figure before a second's worth, nor once the transfer stalls", () => {
    const meter = new SpeedMeter(5_000);
    meter.sample("a", 0, 0);
    meter.sample("a", MB, 400);
    expect(meter.rate("a", 400)).toBeUndefined();
    meter.sample("a", 3 * MB, 2_000);
    expect(meter.rate("a", 2_000)).toBeDefined();
    expect(meter.rate("a", 7_100)).toBeUndefined();
  });

  test("starts over when a job's count goes back (a restart from 0)", () => {
    const meter = new SpeedMeter(5_000);
    meter.sample("a", 0, 0);
    meter.sample("a", 10 * MB, 2_000);
    meter.sample("a", 0, 2_500);
    expect(meter.rate("a", 2_500)).toBeUndefined();
  });

  test("keeps only the jobs it is told to", () => {
    const meter = new SpeedMeter(5_000);
    meter.sample("a", 0, 0);
    meter.sample("a", MB, 2_000);
    meter.keepOnly(new Set(["b"]));
    expect(meter.rate("a", 2_000)).toBeUndefined();
  });

  test("time left needs a total and a moving transfer", () => {
    expect(secondsLeft({ done: MB, total: 11 * MB }, MB)).toBe(10);
    expect(secondsLeft({ done: MB }, MB)).toBeUndefined();
    expect(secondsLeft({ done: MB, total: 2 * MB }, 0)).toBeUndefined();
  });
});
