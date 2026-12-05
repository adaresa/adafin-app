import { drawnShare, wavePath } from "./Wave";

jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);

// The logo's wave, as the mark and the splash draw it.
const BRAND_WAVE = "M2 6c6-4 10-4 14 0s9 4 14 0 10-4 14 0 9 4 14 0";

describe("The wave", () => {
  test("at rest it is the logo's wave", () => {
    expect(wavePath(6, 1, 1, 1, 1).replaceAll(" -", "-")).toBe(BRAND_WAVE);
  });

  test("each arc takes its own height, crests up and troughs down", () => {
    expect(wavePath(6, 2, 0.5, 1, 0)).toBe(
      "M2 6c6 -8 10 -8 14 0s9 2 14 0 10 -4 14 0 9 0 14 0",
    );
  });

  test("draws itself in with the last stretch of the scroll", () => {
    expect(drawnShare(200, 1)).toBe(0);
    expect(drawnShare(60, 1)).toBe(0);
    expect(drawnShare(33, 1)).toBeCloseTo(0.5);
    expect(drawnShare(6, 1)).toBe(1);
    expect(drawnShare(0, 1)).toBe(1);
  });

  test("a pull past the end leaves it drawn", () => {
    expect(drawnShare(-80, 1)).toBe(1);
  });

  test("an appearing wave is drawn no further than its own draw-in", () => {
    expect(drawnShare(0, 0.4)).toBe(0.4);
  });
});
