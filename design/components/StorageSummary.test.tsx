import { act, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import {
  holdSharedValueWrites,
  releaseSharedValueWrites,
} from "@/test-utils/reanimated";
import { useReduceMotion } from "../useReduceMotion";
import { StorageSummary } from "./StorageSummary";

jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);

let change: (reduce: boolean) => void = () => {};

function Listening() {
  useReduceMotion();
  return null;
}

/** Reduce Motion switched on in the system, with the app already listening. */
const turnOnReduceMotion = async () => {
  const view = await render(<Listening />);
  await view.unmount();
  await act(async () => change(true));
};
beforeAll(() => {
  jest.spyOn(AccessibilityInfo, "addEventListener").mockImplementation(((
    event: string,
    listener: never,
  ) => {
    // Reduce Transparency (the glass) listens the same way.
    if (event === "reduceMotionChanged") change = listener;
    return { remove: () => {} };
  }) as never);
  jest
    .spyOn(AccessibilityInfo, "isReduceMotionEnabled")
    .mockResolvedValue(false);
});
afterEach(async () => {
  releaseSharedValueWrites();
  await act(async () => change(false));
});

const summary = (fraction: number) => (
  <StorageSummary
    used='12 GB'
    lines={[]}
    fraction={fraction}
    accessibilityLabel='Adafin uses 12 GB'
  />
);

type HostNode = {
  type: string;
  props: Record<string, unknown>;
  children?: (HostNode | string)[] | null;
};

const circles = (node: HostNode | string): HostNode[] =>
  typeof node === "string"
    ? []
    : [
        ...(node.type === "RNSVGCircle" ? [node] : []),
        ...(node.children ?? []).flatMap(circles),
      ];

/** How much of the ring the accent arc covers (0–1), and whether it draws at all. */
const arc = () => {
  const circle = circles(screen.toJSON() as HostNode).find(
    (node) => node.props.strokeDashoffset !== undefined,
  );
  const props = circle?.props ?? {};
  const length = Number((props.strokeDasharray as string[])[0]);
  return {
    covered: 1 - Number(props.strokeDashoffset) / length,
    drawn: Number(props.strokeOpacity) > 0,
  };
};

describe("The storage ring", () => {
  test("starts empty and fills to the space used", async () => {
    // Before the UI thread takes the fill, the ring shows its first frame.
    holdSharedValueWrites();
    await render(summary(0.4));
    expect(arc()).toEqual({ covered: 0, drawn: false });

    await act(async () => releaseSharedValueWrites());
    expect(arc().covered).toBeCloseTo(0.4);
    expect(arc().drawn).toBe(true);
  });

  test("moves to a new value when usage changes", async () => {
    const view = await render(summary(0.4));
    await view.rerender(summary(0.55));
    expect(arc().covered).toBeCloseTo(0.55);
  });

  test("draws nothing, not a dot, when nothing is used", async () => {
    await render(summary(0));
    expect(arc().drawn).toBe(false);
  });

  test("with Reduce Motion it is at its value from the first frame", async () => {
    await turnOnReduceMotion();
    holdSharedValueWrites();
    await render(summary(0.4));
    expect(arc().covered).toBeCloseTo(0.4);
  });
});
