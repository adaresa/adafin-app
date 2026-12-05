import { act, render, screen } from "@testing-library/react-native";
import { useEffect } from "react";
import { AccessibilityInfo, Text } from "react-native";
import { StateTransition } from "./StateTransition";

// Animations land at once, as in the shared double, but their end callbacks
// wait until a spec says the animation has run its course.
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

const finishAnimations = () =>
  act(async () => {
    for (const end of mockEnds.splice(0)) end();
  });

const all = { includeHiddenElements: true };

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

beforeEach(() => {
  announce.mockClear();
  mockEnds.length = 0;
});

const slot = (state: string, extra: object = {}) => (
  <StateTransition stateKey={state} popFrom={0.7} {...extra}>
    <Text>{state}</Text>
  </StateTransition>
);

describe("A state transition", () => {
  test("at rest it shows only its content", async () => {
    await render(slot("Request"));
    expect(screen.getAllByText("Request", all)).toHaveLength(1);
  });

  test("a new state comes in over the old one, which screen readers no longer meet, until the swap ends", async () => {
    const view = await render(slot("Request"));
    await view.rerender(slot("Requested"));

    expect(screen.getByText("Requested")).toBeTruthy();
    expect(screen.getByText("Request", all)).toBeTruthy();
    expect(screen.queryByText("Request")).toBeNull();

    await finishAnimations();
    expect(screen.queryByText("Request", all)).toBeNull();
    expect(screen.getByText("Requested")).toBeTruthy();
  });

  test("the content is not mounted again when a swap starts or ends", async () => {
    const mounts: string[] = [];
    const unmounts: string[] = [];
    function Probe({ label }: { label: string }) {
      // Mounted once per place it is drawn; a new label is a new render.
      useEffect(() => {
        mounts.push(label);
        return () => {
          unmounts.push(label);
        };
      }, []);
      return <Text>{label}</Text>;
    }
    const probe = (state: string) => (
      <StateTransition stateKey={state} resize>
        <Probe label={state} />
      </StateTransition>
    );

    const view = await render(probe("queued"));
    await view.rerender(probe("downloading"));
    await finishAnimations();

    // The slot's own content stayed mounted throughout; only the copy of
    // "queued" laid over it came and went.
    expect(mounts).toEqual(["queued", "queued"]);
    expect(unmounts).toEqual(["queued"]);
    expect(screen.getByText("downloading")).toBeTruthy();
  });

  test("a change in the middle of a swap leaves only the content it replaces", async () => {
    const view = await render(slot("Favorite"));
    await view.rerender(slot("Favorited"));
    await view.rerender(slot("Favorite again"));

    // The first state is gone at once; the second leaves; the third arrives.
    expect(screen.queryByText("Favorite", all)).toBeNull();
    expect(screen.getByText("Favorited", all)).toBeTruthy();
    expect(screen.queryByText("Favorited")).toBeNull();
    expect(screen.getByText("Favorite again")).toBeTruthy();

    await finishAnimations();
    expect(screen.queryByText("Favorited", all)).toBeNull();
    expect(screen.getAllByText("Favorite again", all)).toHaveLength(1);
  });

  test("new content for the same state changes in place", async () => {
    const view = await render(
      <StateTransition stateKey='request'>
        <Text>Request</Text>
      </StateTransition>,
    );
    await view.rerender(
      <StateTransition stateKey='request'>
        <Text>Requesting…</Text>
      </StateTransition>,
    );
    expect(screen.getAllByText(/Request/, all)).toHaveLength(1);
  });

  test("reads a new state out, but not the one it opens with", async () => {
    const view = await render(slot("Requested", { announce: "Requested" }));
    expect(announce).not.toHaveBeenCalled();

    await view.rerender(slot("Adding", { announce: "Adding" }));
    expect(announce).toHaveBeenCalledWith("Adding");
  });
});
