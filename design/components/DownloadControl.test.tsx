import { act, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import { DownloadControl } from "./DownloadControl";

// Animations land at once, but their end callbacks wait for the spec.
const mockEnds: (() => void)[] = [];
jest.mock("react-native-reanimated", () => {
  const double = jest.requireActual("@/test-utils/reanimated").reanimatedModule;
  const finishing = (to: unknown, ...rest: unknown[]) => {
    const callback = rest.find((arg) => typeof arg === "function") as
      | ((mockFinished: boolean) => void)
      | undefined;
    if (callback) mockEnds.push(() => callback(true));
    return to;
  };
  return { ...double, withTiming: finishing, withSpring: finishing };
});

// Tests read translation keys.
const DONE = "adafin.design.download_done";

/** The glyphs drawn, by their SVG parts: the ring has a stop square, the check has none. */
const drawn = () => {
  const json = JSON.stringify(screen.toJSON());
  const count = (part: string) => json.split(`"${part}"`).length - 1;
  return { glyphs: count("RNSVGSvgView"), rects: count("RNSVGRect") };
};

let announce: jest.SpyInstance;
beforeAll(() => {
  jest
    .spyOn(AccessibilityInfo, "addEventListener")
    .mockImplementation((() => ({ remove: () => {} })) as never);
  jest
    .spyOn(AccessibilityInfo, "isReduceMotionEnabled")
    .mockResolvedValue(false);
  announce = jest
    .spyOn(AccessibilityInfo, "announceForAccessibility")
    .mockImplementation(() => {});
});

afterEach(() => {
  jest.useRealTimers();
  mockEnds.length = 0;
});

describe("A download finishing on screen", () => {
  test("closes its ring, then turns into the check and says so", async () => {
    jest.useFakeTimers();
    const view = await render(
      <DownloadControl status='downloading' progress={0.9} />,
    );
    await view.rerender(<DownloadControl status='done' progress={1} />);

    // The label is right at once; the glyph is still the ring, closing.
    expect(screen.getByLabelText(DONE)).toBeTruthy();
    expect(drawn()).toEqual({ glyphs: 1, rects: 1 });
    expect(announce).not.toHaveBeenCalled();

    await act(async () => {
      jest.advanceTimersByTime(1_000);
    });
    // Then the check comes in over the fading ring, and is read out.
    expect(drawn()).toEqual({ glyphs: 2, rects: 1 });
    expect(announce).toHaveBeenCalledWith(DONE);

    await act(async () => {
      for (const end of mockEnds.splice(0)) end();
    });
    // Only the check is left.
    expect(drawn()).toEqual({ glyphs: 1, rects: 0 });
  });
});
