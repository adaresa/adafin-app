import { act, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, StyleSheet } from "react-native";
import {
  holdSharedValueWrites,
  releaseSharedValueWrites,
} from "@/test-utils/reanimated";
import { BADGE_POP_FROM } from "../motion";
import { forgetShownBadges } from "../shownBadges";
import { useReduceMotion } from "../useReduceMotion";
import { EntranceScreen } from "./Entrance";
import { NewBadge } from "./NewBadge";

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
// The UI thread doesn't take the entrance's start until a spec lets it, so
// what a spec reads is the first frame drawn.
beforeEach(() => {
  forgetShownBadges();
  holdSharedValueWrites();
});
afterEach(async () => {
  releaseSharedValueWrites();
  await act(async () => change(false));
});

// Its text is part of the card's label, so the badge is hidden from VoiceOver.
const hidden = { includeHiddenElements: true };

/** The badge's first frame: the double's animated style is what it holds at render. */
const firstFrame = (label: string) => {
  let node = screen.getByText(label, hidden).parent;
  while (node) {
    const style = StyleSheet.flatten(node.props.style);
    if (node.type === "View" && style?.transform) {
      const [{ scale }] = style.transform as { scale: number }[];
      return { opacity: style.opacity, scale };
    }
    node = node.parent;
  }
  throw new Error("no badge");
};

describe("The New badge", () => {
  test("pops in the first time it shows", async () => {
    await render(<NewBadge id='solo' label='3 new' />);
    expect(firstFrame("3 new")).toEqual({ opacity: 0, scale: BADGE_POP_FROM });
  });

  test("is simply there when the same card shows again", async () => {
    // A tab switch, a refetch or a row scrolled back mounts the card again.
    const view = await render(<NewBadge id='solo' label='3 new' />);
    await view.unmount();

    await render(<NewBadge id='solo' label='3 new' />);
    expect(firstFrame("3 new")).toEqual({ opacity: 1, scale: 1 });
  });

  test("pops again when its count changes", async () => {
    const view = await render(<NewBadge id='solo' label='3 new' />);
    await view.unmount();

    await render(<NewBadge id='solo' label='4 new' />);
    expect(firstFrame("4 new").opacity).toBe(0);
  });

  test("with Reduce Motion it fades in at its size", async () => {
    await turnOnReduceMotion();
    await render(<NewBadge id='solo' label='3 new' />);

    expect(firstFrame("3 new")).toEqual({ opacity: 0, scale: 1 });
  });

  test("pops again for the next account", async () => {
    const view = await render(<NewBadge id='solo' label='3 new' />);
    await view.unmount();

    // What the app does on sign-out and a user switch.
    forgetShownBadges();
    await render(<NewBadge id='solo' label='3 new' />);
    expect(firstFrame("3 new").opacity).toBe(0);
  });
});

describe("A New badge on a screen behind another", () => {
  // Tab roots load at launch behind Home.
  beforeEach(releaseSharedValueWrites);

  const on = (focused: boolean) => (
    <EntranceScreen focused={focused}>
      <NewBadge id='solo' label='3 new' />
    </EntranceScreen>
  );

  test("waits, hidden, and pops when the screen comes to the front", async () => {
    const view = await render(on(false));
    await view.rerender(on(false));
    expect(firstFrame("3 new").opacity).toBe(0);

    await view.rerender(on(true));
    await view.rerender(on(true));
    expect(firstFrame("3 new")).toEqual({ opacity: 1, scale: 1 });
  });

  test("still pops when first seen, if it was only ever mounted out of sight", async () => {
    const view = await render(on(false));
    await view.unmount();

    holdSharedValueWrites();
    await render(on(true));
    expect(firstFrame("3 new")).toEqual({ opacity: 0, scale: BADGE_POP_FROM });
  });
});
