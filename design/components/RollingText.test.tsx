import { act, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import {
  RollingText,
  rollDuration,
  rollLetterProgress,
  rollStep,
  sharedStart,
} from "./RollingText";

jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);

// The label is hidden from screen readers: the control beside it speaks.
const hidden = { includeHiddenElements: true };

describe("A rolling label", () => {
  test("the letters two texts start with stay where they are", () => {
    expect(sharedStart("Wi-Fi only", "Wi-Fi and cellular")).toBe(6);
    expect(sharedStart("On", "Off")).toBe(1);
    expect(sharedStart("Same", "Same")).toBe(4);
    expect(sharedStart("", "Any")).toBe(0);
  });

  test("letters start one after another and each runs its own course", () => {
    const step = rollStep(4);
    expect(rollLetterProgress(0, 0, step, 0)).toBe(0);
    expect(rollLetterProgress(120, 0, step, 0)).toBeCloseTo(0.5);
    expect(rollLetterProgress(120, 2, step, 0)).toBeLessThan(0.5);
    expect(rollLetterProgress(10_000, 3, step, 0)).toBe(1);
  });

  test("a long text spreads its letters over the same short while", () => {
    expect(rollStep(40)).toBeLessThan(rollStep(4));
    expect(rollDuration(40)).toBeLessThanOrEqual(rollDuration(12) + 1);
    expect(rollDuration(40)).toBeLessThan(600);
  });

  test("every letter has landed when the roll ends", () => {
    for (const count of [1, 4, 12, 40]) {
      const last = rollLetterProgress(
        rollDuration(count),
        count - 1,
        rollStep(count),
        90,
      );
      expect(last).toBeCloseTo(1);
    }
  });

  test("shows the new text after a change", async () => {
    const view = await render(<RollingText text='Wi-Fi only' />);
    expect(screen.getAllByText("Wi-Fi only", hidden).length).toBeGreaterThan(0);

    await view.rerender(<RollingText text='Wi-Fi and cellular' />);

    expect(screen.getByText("Wi-Fi and cellular", hidden)).toBeTruthy();
  });

  test("with Reduce Motion the text just changes, with no letters set apart", async () => {
    let change: (reduce: boolean) => void = () => {};
    jest.spyOn(AccessibilityInfo, "addEventListener").mockImplementation(((
      _event: string,
      listener: never,
    ) => {
      change = listener;
      return { remove: () => {} };
    }) as never);
    jest
      .spyOn(AccessibilityInfo, "isReduceMotionEnabled")
      .mockResolvedValue(false);

    const view = await render(<RollingText text='On' />);
    expect(screen.getByText("n", hidden)).toBeTruthy();

    // The setting changes while the app runs.
    await act(async () => change(true));
    expect(screen.queryByText("n", hidden)).toBeNull();

    await view.rerender(<RollingText text='Off' />);
    expect(screen.getByText("Off", hidden)).toBeTruthy();
    expect(screen.queryByText("f", hidden)).toBeNull();
  });
});
