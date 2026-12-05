import { act, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import { DownloadControl } from "./DownloadControl";

jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);

// Tests read translation keys.
const DONE = "adafin.design.download_done";

/** How many glyphs are drawn: two while one crosses over to the next. */
const glyphs = () =>
  JSON.stringify(screen.toJSON()).split('"RNSVGSvgView"').length - 1;

beforeAll(() => {
  jest
    .spyOn(AccessibilityInfo, "addEventListener")
    .mockImplementation((() => ({ remove: () => {} })) as never);
  jest
    .spyOn(AccessibilityInfo, "isReduceMotionEnabled")
    .mockResolvedValue(false);
});

afterEach(() => {
  jest.useRealTimers();
});

describe("A download finishing on screen", () => {
  test("is heard as done at once, while its ring closes before the check comes in", async () => {
    jest.useFakeTimers();
    const view = await render(
      <DownloadControl status='downloading' progress={0.9} />,
    );
    await view.rerender(<DownloadControl status='done' progress={1} />);

    // VoiceOver hears the real state straight away.
    expect(screen.getByLabelText(DONE)).toBeTruthy();
    // The glyph is still the ring: nothing is crossing over yet.
    expect(glyphs()).toBe(1);

    await act(async () => {
      jest.advanceTimersByTime(1_000);
    });

    // Now the check comes in as the full ring fades.
    expect(glyphs()).toBe(2);
    expect(screen.getByLabelText(DONE)).toBeTruthy();
  });
});
