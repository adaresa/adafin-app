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

  test("a pull past the end leaves it drawn", () => {
    expect(drawnShare(-80, 1)).toBe(1);
  });
});
