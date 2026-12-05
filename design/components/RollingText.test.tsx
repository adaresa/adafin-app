import { act, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import { RollingText, sharedStart } from "./RollingText";

jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);

// The label is hidden from screen readers: the control beside it speaks.
const hidden = { includeHiddenElements: true };

// The app listens to the system once, for its whole life.
let change: (reduce: boolean) => void = () => {};
beforeAll(() => {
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
});

describe("A rolling label", () => {
  test("the letters two texts start with stay where they are", () => {
    expect(sharedStart("Wi-Fi only", "Wi-Fi and cellular")).toBe(6);
    expect(sharedStart("On", "Off")).toBe(1);
    expect(sharedStart("Same", "Same")).toBe(4);
    expect(sharedStart("", "Any")).toBe(0);
  });

  test("shows the new text after a change", async () => {
    const view = await render(<RollingText text='Wi-Fi only' />);
    expect(screen.getAllByText("Wi-Fi only", hidden).length).toBeGreaterThan(0);

    await view.rerender(<RollingText text='Wi-Fi and cellular' />);

    expect(screen.getByText("Wi-Fi and cellular", hidden)).toBeTruthy();
  });

  test("with Reduce Motion the text just changes, with no letters set apart", async () => {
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
