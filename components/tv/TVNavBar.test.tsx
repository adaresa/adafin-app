import { act, fireEvent, render, screen } from "@testing-library/react-native";
import type { ComponentProps } from "react";
import { Animated, StyleSheet } from "react-native";
import { TV_NAV_BAR_FOCUSED } from "@/utils/atoms/tvNavBar";
import { eventBus } from "@/utils/eventBus";
import { TVNavBar } from "./TVNavBar";

jest.mock("@/providers/JellyfinProvider", () =>
  jest.requireActual("@/test-utils/realSessionAtoms"),
);

const tabs = [
  { key: "(home)", label: "Home" },
  { key: "(search)", label: "Search" },
];
const bar = (props: Partial<ComponentProps<typeof TVNavBar>> = {}) => (
  <TVNavBar
    tabs={tabs}
    activeTabKey='(home)'
    onTabChange={() => {}}
    {...props}
  />
);
const opacity = () =>
  StyleSheet.flatten(screen.root?.props.style as never) as { opacity: number };

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());
const settle = () => act(async () => jest.advanceTimersByTime(500));

test("steps aside over a scrolled page and is back when the remote reaches it", async () => {
  const reached = jest.fn();
  const stop = eventBus.on(TV_NAV_BAR_FOCUSED, reached);
  const fades = jest.spyOn(Animated, "timing");
  await render(bar({ stepsAside: true }));
  await settle();
  expect(opacity().opacity).toBe(0);
  // Still in the remote's reach: with no row above, up must lead somewhere.
  expect(screen.getByTestId("tv-nav-home").props.focusable).toBe(true);

  await fireEvent(screen.getByTestId("tv-nav-home"), "focus");
  expect(fades).toHaveBeenLastCalledWith(
    expect.anything(),
    expect.objectContaining({ toValue: 1, duration: 160 }),
  );
  expect(reached).toHaveBeenCalledTimes(1);
  stop();
});

test.each(["hidden", "covered"])(
  "nothing of a %s bar takes the focus",
  async (state) => {
    await render(bar({ [state]: true }));
    for (const id of ["tv-nav-home", "tv-nav-search"])
      expect(
        screen.getByTestId(id, { includeHiddenElements: true }).props.focusable,
      ).toBe(false);
  },
);

test("asks for the focus only once the tab has changed", async () => {
  const asks = (id: string) =>
    screen.getByTestId(id).props.hasTVPreferredFocus as boolean;
  await render(bar());
  expect(asks("tv-nav-home")).toBe(false);
  await screen.rerender(bar({ activeTabKey: "(search)" }));
  expect(asks("tv-nav-search")).toBe(true);
  await screen.rerender(bar());
  expect(asks("tv-nav-home")).toBe(true);
});
