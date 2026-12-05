import { fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Text } from "react-native";
import { StateTransition } from "./StateTransition";

jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);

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

beforeEach(() => announce.mockClear());

const slot = (state: string, extra: object = {}) => (
  <StateTransition stateKey={state} {...extra}>
    <Text>{state}</Text>
  </StateTransition>
);

describe("A state transition", () => {
  test("at rest it shows only its content", async () => {
    await render(slot("Request"));
    expect(screen.getAllByText("Request", all)).toHaveLength(1);
  });

  test("a new state comes in over the old one, which screen readers no longer meet", async () => {
    const view = await render(slot("Request"));
    await view.rerender(slot("Requested"));

    // Both are drawn while they cross-fade; only the new one is read.
    expect(screen.getByText("Requested")).toBeTruthy();
    expect(screen.getByText("Request", all)).toBeTruthy();
    expect(screen.queryByText("Request")).toBeNull();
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

  test("a resize waits for the new content's size before it moves", async () => {
    const view = await render(slot("Requested", { resize: true }));
    // The slot itself, the nearest view that measures itself.
    let measured = screen.getByText("Requested").parent;
    while (measured && !measured.props.onLayout) measured = measured.parent;
    await fireEvent(measured!, "layout", {
      nativeEvent: { layout: { width: 80, height: 24 } },
    });
    await view.rerender(slot("In your library", { resize: true }));

    // The old size holds until the new content has a size to move to.
    expect(screen.getByText("Requested", all)).toBeTruthy();
    expect(screen.getByText("In your library")).toBeTruthy();
  });

  test("a resize with no size known yet just swaps", async () => {
    const view = await render(slot("Requested", { resize: true }));
    await view.rerender(slot("Adding", { resize: true }));
    expect(screen.queryByText("Requested", all)).toBeNull();
    expect(screen.getByText("Adding")).toBeTruthy();
  });
});
