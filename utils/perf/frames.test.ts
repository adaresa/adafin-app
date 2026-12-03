import { frameSample } from "./frames";

describe("frameSample", () => {
  test("dropped frames as a share of what the display should have shown", () => {
    const sample = frameSample(
      "home-scroll",
      {
        seconds: 10,
        frames: 570,
        dropped: 30,
        longestFrameMs: 83.33,
        frameIntervalMs: 16.667,
      },
      540,
    );
    expect(sample).toEqual({
      label: "home-scroll",
      seconds: 10,
      frames: 570,
      dropped: 30,
      droppedPct: 5,
      longestFrameMs: 83.3,
      jsFrames: 540,
      jsDropped: 60,
    });
  });

  test("no frames is no division by zero", () => {
    const sample = frameSample(
      "x",
      {
        seconds: 0,
        frames: 0,
        dropped: 0,
        longestFrameMs: 0,
        frameIntervalMs: 0,
      },
      0,
    );
    expect(sample.droppedPct).toBe(0);
    expect(sample.jsDropped).toBeUndefined();
  });
});
