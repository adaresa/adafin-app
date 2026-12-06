import { act, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, StyleSheet, Text } from "react-native";
import {
  holdSharedValueWrites,
  releaseSharedValueWrites,
} from "@/test-utils/reanimated";
import { entrance } from "../motion";
import { useReduceMotion } from "../useReduceMotion";
import {
  claimEntranceDelay,
  Entrance,
  EntranceScreen,
  Reveal,
  useEntranceSettled,
  useFirstLoad,
} from "./Entrance";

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

/** A screen as the app's are: its first load waits for it to be in front. */
function Feed({
  ready,
  rows,
  focused = true,
}: {
  ready: boolean;
  rows: string[];
  focused?: boolean;
}) {
  const firstLoad = useFirstLoad(ready && focused);
  return (
    <EntranceScreen focused={focused}>
      {ready ? (
        rows.map((row) => (
          <Entrance key={row} when={firstLoad}>
            <Text>{row}</Text>
          </Entrance>
        ))
      ) : (
        <Text>Loading</Text>
      )}
    </EntranceScreen>
  );
}

/** Where a part stands now, its entrance writes landed (the double draws what it holds at render). */
const nowShown = firstFrame;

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

describe("A screen behind another", () => {
  // Tab roots load at launch behind Home, often from the cached data.
  beforeEach(releaseSharedValueWrites);

  test("keeps its rows hidden until it comes to the front, then brings them in", async () => {
    const view = await render(
      <Feed ready focused={false} rows={["Up next"]} />,
    );
    await view.rerender(<Feed ready focused={false} rows={["Up next"]} />);
    expect(nowShown("Up next")?.opacity).toBe(0);

    await view.rerender(<Feed ready focused rows={["Up next"]} />);
    await view.rerender(<Feed ready focused rows={["Up next"]} />);
    expect(nowShown("Up next")).toEqual({ opacity: 1, rise: 0 });
  });

  test("plays its first load once: back in front later, a new row is just there", async () => {
    const view = await render(
      <Feed ready focused={false} rows={["Up next"]} />,
    );
    await view.rerender(<Feed ready focused rows={["Up next"]} />);
    await view.rerender(<Feed ready focused={false} rows={["Up next"]} />);
    await view.rerender(<Feed ready focused rows={["Up next", "Movies"]} />);

    expect(firstFrame("Movies")).toBeUndefined();
  });

  test("brings its parts in top to bottom, whichever part loaded them", async () => {
    // Watch: the chips follow the screen's load, each shelf its own.
    const settled: Record<string, number | null> = {};
    const Part = ({ name }: { name: string }) => {
      settled[name] = useEntranceSettled();
      return <Text>{name}</Text>;
    };
    function Watch({ focused }: { focused: boolean }) {
      const firstLoad = useFirstLoad(focused);
      return (
        <EntranceScreen focused={focused}>
          <Entrance when={firstLoad}>
            <Part name='Chips' />
          </Entrance>
          <Reveal ready>
            <Part name='Movies' />
          </Reveal>
          <Reveal ready>
            <Part name='Shows' />
          </Reveal>
        </EntranceScreen>
      );
    }
    const view = await render(<Watch focused={false} />);
    await view.rerender(<Watch focused />);

    const { Chips, Movies, Shows } = settled;
    expect(Chips).not.toBeNull();
    expect(Movies).toBe((Chips ?? 0) + entrance.rowStep);
    expect(Shows).toBe((Chips ?? 0) + 2 * entrance.rowStep);
  });

  test("a part loading on its own waits for the screen too", async () => {
    const shelf = (focused: boolean) => (
      <EntranceScreen focused={focused}>
        <Reveal ready placeholder={<Text>Skeleton</Text>}>
          <Text>Shows</Text>
        </Reveal>
      </EntranceScreen>
    );
    const view = await render(shelf(false));
    await view.rerender(shelf(false));
    expect(nowShown("Shows")?.opacity).toBe(0);

    await view.rerender(shelf(true));
    await view.rerender(shelf(true));
    expect(nowShown("Shows")?.opacity).toBe(1);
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
