import { playbackStartedAt } from "./player";

describe("playbackStartedAt", () => {
  test("playback began as long ago as the clock moved", () => {
    // At 10 000 ms the position is 1.2 s past where it started.
    expect(playbackStartedAt(600, 601.2, 10_000)).toBeCloseTo(8800);
    // The first tick that moved at all is enough.
    expect(playbackStartedAt(988, 988.333, 10_000)).toBeCloseTo(9667);
  });

  test("waits until the clock has moved enough to tell", () => {
    // The duration arriving reports the start position before any frame.
    expect(playbackStartedAt(600, 600.02, 10_000)).toBeUndefined();
  });

  test("a jump further than playback alone is no estimate (a seek)", () => {
    expect(playbackStartedAt(0, 30, 10_000)).toBeUndefined();
  });
});
