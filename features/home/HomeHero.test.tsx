import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react-native";
import { AccessibilityInfo, Dimensions, StyleSheet, Text } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import type { HeroModel } from "./cards";
import { HomeHero } from "./HomeHero";

type ListEvent = { contentOffset: { x: number } };
/** The pages' list, driven by hand: its events in, its scrolls out. */
const mockList = {
  events: {} as Record<
    | "onScroll"
    | "onBeginDrag"
    | "onEndDrag"
    | "onMomentumBegin"
    | "onMomentumEnd",
    (event: ListEvent) => void
  >,
  scrollTo: jest.fn(),
};
jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("@/test-utils/reanimated").reanimatedModule,
  useAnimatedScrollHandler: (events: typeof mockList.events) => {
    mockList.events = events;
    return () => {};
  },
  scrollTo: (_: unknown, x: number, __: number, animated: boolean) =>
    mockList.scrollTo(x, animated),
  useReducedMotion: () => false,
  __esModule: true,
}));
jest.mock("expo-router", () => ({
  ...jest.requireActual("@/test-utils/expoRouterModule"),
  useIsFocused: () => true,
}));
jest.mock("@/features/syncplay/SyncPlayButton", () => ({
  SyncPlayButton: () => null,
}));
jest.mock("@/hooks/useFavorite", () => ({
  useFavorite: () => ({ isFavorite: false, toggleFavorite: () => {} }),
}));
jest.mock("@/features/manhwa/library/queries", () => ({
  useManhwaContext: () => ({ ready: false }),
}));
jest.mock("@/features/manhwa/downloads/useDownloadActions", () => ({
  useDownloadActions: () => ({ downloadMany: async () => {} }),
}));

const page = (name: string): HeroModel => ({
  key: name,
  image: {
    uri: `https://media.example.com/${name}.jpg`,
    aspect: 2 / 3,
    fit: "fill",
  },
  eyebrow: "Continue watching",
  title: name,
  kind: "movie",
  meta: "42 min left",
  action: {
    label: "Resume",
    icon: "play",
    run: { kind: "play", item: { Id: name, Type: "Movie" } },
  },
  entry: {
    source: "jellyfin",
    key: `jellyfin:${name}`,
    item: { Id: name, Type: "Movie" },
  } as HeroModel["entry"],
});

const mockMenu = jest.fn();
const renderHero = (pages: HeroModel[], scrolled = 0) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <HomeHero
        pages={pages}
        favoriteSeriesIds={new Set()}
        onAction={() => {}}
        onMenu={mockMenu}
        header={<Text>Header</Text>}
        scrollY={{ value: scrolled } as SharedValue<number>}
      />
    </QueryClientProvider>,
  );

// Copies of the end pages are drawn for the loop, hidden from screen readers.
const shown = { includeHiddenElements: false };
const drawn = { includeHiddenElements: true };

describe("The paging hero", () => {
  afterEach(() => jest.restoreAllMocks());

  // The header and the dots used to be drawn by every page, so they slid
  // away with the artwork on a swipe.
  test("draws its header once, over the pages rather than in them", async () => {
    await renderHero([page("First"), page("Second")]);

    const pages = screen.getByLabelText("adafin.home.featured");
    expect(within(pages).getByText("First", shown)).toBeTruthy();
    expect(within(pages).queryByText("Header")).toBeNull();
    expect(screen.getAllByText("Header")).toHaveLength(1);
  });

  // It used to slide up behind the clock, the two on top of each other.
  // Faded, its account button still opened Account from an empty corner.
  test.each([
    [0, 1, "box-none"],
    [40, 0.01, "none"],
  ])(
    "scrolled %d pt, its header's opacity is %d and its touches %s",
    async (scrolled, opacity, touches) => {
      await renderHero([page("First")], scrolled);
      const { style, pointerEvents } =
        screen.getByTestId("fading-header").props;
      expect(StyleSheet.flatten(style).opacity).toBeCloseTo(opacity);
      expect(pointerEvents).toBe(touches);
    },
  );

  test("draws one set of dots, outside the pages", async () => {
    await renderHero([page("First"), page("Second")]);

    const pages = screen.getByLabelText("adafin.home.featured");
    expect(
      within(pages).queryByLabelText("adafin.home.featured_page"),
    ).toBeNull();
    const dots = screen.getAllByLabelText("adafin.home.featured_page");
    expect(dots).toHaveLength(1);
    expect(dots[0].props.accessibilityValue).toEqual({ text: "1 / 2" });
  });

  test("loops: an end page is drawn again past the other end, unseen by a screen reader", async () => {
    await renderHero([page("First"), page("Second"), page("Third")]);

    expect(screen.getAllByText("First", drawn)).toHaveLength(2);
    expect(screen.getAllByText("Second", drawn)).toHaveLength(1);
    for (const title of ["First", "Second", "Third"]) {
      expect(screen.getAllByText(title, shown)).toHaveLength(1);
    }
  });

  test("a screen reader steps round the pages on the dots, though they don't loop then", async () => {
    jest
      .spyOn(AccessibilityInfo, "isScreenReaderEnabled")
      .mockResolvedValue(true);
    await renderHero([page("First"), page("Second"), page("Third")]);
    // No copies while a screen reader runs.
    expect(await screen.findAllByText("First", drawn)).toHaveLength(1);
    const dots = screen.getByLabelText("adafin.home.featured_page");

    await fireEvent(dots, "accessibilityAction", {
      nativeEvent: { actionName: "decrement" },
    });
    expect(dots.props.accessibilityValue).toEqual({ text: "3 / 3" });

    await fireEvent(dots, "accessibilityAction", {
      nativeEvent: { actionName: "increment" },
    });
    expect(dots.props.accessibilityValue).toEqual({ text: "1 / 3" });
  });

  test("has no dots and no copies with a single page", async () => {
    await renderHero([page("Only")]);

    expect(screen.queryByLabelText("adafin.home.featured_page")).toBeNull();
    expect(screen.getAllByText("Only")).toHaveLength(1);
  });

  describe("after a quick swipe", () => {
    const WIDTH = Dimensions.get("window").width;
    // [copy of C] A B C [copy of A].
    const swipe = (to: number) =>
      act(async () => {
        const at = { contentOffset: { x: WIDTH * to } };
        mockList.events.onBeginDrag(at);
        mockList.events.onScroll(at);
        mockList.events.onEndDrag(at);
        mockList.events.onMomentumBegin(at);
      });
    const event = (name: "onScroll" | "onMomentumEnd", to: number) =>
      act(async () =>
        mockList.events[name]({ contentOffset: { x: WIDTH * to } }),
      );
    const wait = (ms: number) =>
      act(async () => {
        jest.advanceTimersByTime(ms);
      });

    beforeEach(async () => {
      jest.useFakeTimers();
      jest
        .spyOn(AccessibilityInfo, "isScreenReaderEnabled")
        .mockResolvedValue(false);
      await renderHero([page("A"), page("B"), page("C")]);
      mockList.scrollTo.mockClear();
    });
    afterEach(() => jest.useRealTimers());

    // A slow Android phone says the slide ended while it still runs.
    test("a slide that still runs is left alone", async () => {
      await swipe(1.2);
      await event("onMomentumEnd", 1.2);
      for (const at of [1.3, 1.5, 1.8, 2]) {
        await wait(200);
        await event("onScroll", at);
      }
      await wait(1000);
      expect(mockList.scrollTo).not.toHaveBeenCalled();
    });

    test("a list left between two pages goes to the nearer one", async () => {
      await swipe(1.7);
      await event("onMomentumEnd", 1.7);
      expect(mockList.scrollTo).not.toHaveBeenCalled();
      await wait(1000);
      expect(mockList.scrollTo.mock.calls).toEqual([[WIDTH * 2, true]]);
    });

    test("a list resting on a copy jumps at once to the page it shows", async () => {
      await swipe(3.9);
      await event("onMomentumEnd", 4);
      expect(mockList.scrollTo.mock.calls).toEqual([[WIDTH, false]]);
    });
  });
});

test("a title that stands here keeps its Continue menu", async () => {
  const alone = page("Aurora");
  await renderHero([{ ...alone, continuing: alone.entry }]);
  await fireEvent(screen.getByText("Aurora"), "longPress");
  expect(mockMenu).toHaveBeenCalledWith(alone.entry, "Aurora", false);
});
