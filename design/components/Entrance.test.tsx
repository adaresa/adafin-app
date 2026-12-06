import { act, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, StyleSheet, Text } from "react-native";
import {
  holdSharedValueWrites,
  releaseSharedValueWrites,
} from "@/test-utils/reanimated";
import { entrance } from "../motion";
import { useReduceMotion } from "../useReduceMotion";
import { claimEntranceDelay, Entrance, Reveal, useFirstLoad } from "./Entrance";

jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);

// The app listens to the system once, for its whole life.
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
// The UI thread doesn't take the entrance's start until a spec lets it, so
// what a spec reads is the first frame drawn.
beforeEach(holdSharedValueWrites);
afterEach(async () => {
  releaseSharedValueWrites();
  await act(async () => change(false));
});

/**
 * The first frame a part draws in: the double's animated style is what the
 * component holds at render, before its entrance has started. Undefined for
 * a part drawn with no entrance at all.
 */
const firstFrame = (text: string) => {
  let node = screen.getByText(text).parent;
  while (node) {
    if (node.type === "View") {
      const style = StyleSheet.flatten(node.props.style);
      if (style?.opacity !== undefined) {
        const lift = (style.transform as { translateY: number }[])[0];
        return { opacity: style.opacity, rise: lift.translateY };
      }
    }
    node = node.parent;
  }
  return undefined;
};

function Feed({ ready, rows }: { ready: boolean; rows: string[] }) {
  const firstLoad = useFirstLoad(ready);
  if (!ready) return <Text>Loading</Text>;
  return rows.map((row) => (
    <Entrance key={row} when={firstLoad}>
      <Text>{row}</Text>
    </Entrance>
  ));
}

describe("A screen's first load", () => {
  test("rows that replace the skeleton start hidden and a little low", async () => {
    const view = await render(<Feed ready={false} rows={["Continue"]} />);
    await view.rerender(<Feed ready rows={["Continue", "New for you"]} />);

    expect(firstFrame("Continue")).toEqual({
      opacity: 0,
      rise: entrance.rise,
    });
    expect(firstFrame("New for you")).toEqual({
      opacity: 0,
      rise: entrance.rise,
    });
  });

  test("rows already there when the screen opens arrive too", async () => {
    await render(<Feed ready rows={["Continue"]} />);
    expect(firstFrame("Continue")?.opacity).toBe(0);
  });

  test("a row that turns up on a refetch is simply there", async () => {
    const view = await render(<Feed ready rows={["Continue"]} />);
    await view.rerender(<Feed ready rows={["Continue", "Recently added"]} />);

    expect(firstFrame("Recently added")).toBeUndefined();
  });

  test("going back to loading and returning does not play it again", async () => {
    // A tab switch or a refetch can't bring the skeleton back, but a screen
    // whose query restarts can: the entrance is still the first load's only.
    const view = await render(<Feed ready rows={["Continue"]} />);
    await view.rerender(<Feed ready={false} rows={[]} />);
    await view.rerender(<Feed ready rows={["Continue"]} />);

    expect(firstFrame("Continue")).toBeUndefined();
  });

  test("with Reduce Motion a row only fades in", async () => {
    await turnOnReduceMotion();
    await render(<Feed ready rows={["Continue"]} />);

    expect(firstFrame("Continue")).toEqual({ opacity: 0, rise: 0 });
  });

  test("a part that loads on its own shows its placeholder, then arrives", async () => {
    const view = await render(
      <Reveal ready={false} placeholder={<Text>Skeleton</Text>}>
        <Text>Movies</Text>
      </Reveal>,
    );
    expect(screen.getByText("Skeleton")).toBeTruthy();

    await view.rerender(
      <Reveal ready placeholder={<Text>Skeleton</Text>}>
        <Text>Movies</Text>
      </Reveal>,
    );
    expect(screen.queryByText("Skeleton")).toBeNull();
    expect(firstFrame("Movies")?.opacity).toBe(0);
  });
});

describe("The stagger", () => {
  // A frame boundary: what arrives after it counts from zero again.
  const nextFrame = () =>
    act(
      () =>
        new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
    );

  test("parts arriving together wait one step more each, top to bottom", async () => {
    await nextFrame();
    expect(claimEntranceDelay(entrance.rowStep)).toBe(0);
    expect(claimEntranceDelay(entrance.rowStep)).toBe(entrance.rowStep);
    expect(claimEntranceDelay(entrance.cardStep)).toBe(2 * entrance.rowStep);
    expect(claimEntranceDelay(entrance.cardStep)).toBe(
      2 * entrance.rowStep + entrance.cardStep,
    );
  });

  test("a long grid's last cells wait no longer than the cap", async () => {
    await nextFrame();
    const delays = Array.from({ length: 40 }, () =>
      claimEntranceDelay(entrance.cardStep),
    );
    expect(Math.max(...delays)).toBe(entrance.maxDelay);
  });

  test("a row that loads later starts its own count", async () => {
    await nextFrame();
    claimEntranceDelay(entrance.rowStep);
    claimEntranceDelay(entrance.rowStep);
    await nextFrame();
    expect(claimEntranceDelay(entrance.rowStep)).toBe(0);
  });
});
