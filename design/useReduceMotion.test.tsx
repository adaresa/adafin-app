import { act, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Text } from "react-native";
import { useReduceMotion } from "./useReduceMotion";

// What Reanimated read as the app started: Reduce Motion is on.
jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("@/test-utils/reanimated").reanimatedModule,
  useReducedMotion: () => true,
}));

function Probe() {
  return <Text>{useReduceMotion() ? "still" : "moving"}</Text>;
}

describe("Reduce Motion", () => {
  test("holds from the first frame of a cold start, then follows the system", async () => {
    let answer: (reduce: boolean) => void = () => {};
    let change: (reduce: boolean) => void = () => {};
    jest.spyOn(AccessibilityInfo, "addEventListener").mockImplementation(((
      _event: string,
      listener: never,
    ) => {
      change = listener;
      return { remove: () => {} };
    }) as never);
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockReturnValue(
      new Promise<boolean>((resolve) => {
        answer = resolve;
      }),
    );

    // The system has not answered yet.
    await render(<Probe />);
    expect(screen.getByText("still")).toBeTruthy();

    await act(async () => answer(true));
    expect(screen.getByText("still")).toBeTruthy();

    // Turned off while the app runs.
    await act(async () => change(false));
    expect(screen.getByText("moving")).toBeTruthy();
  });
});
