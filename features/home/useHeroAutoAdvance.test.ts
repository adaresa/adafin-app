import { act, renderHook } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import { HOME_HERO_DWELL_MS } from "@/constants/Home";
import { emitAppState, stubReactNative } from "@/test-utils/reactNative";
import {
  HERO_END_SETTLE_MS,
  heroMayAdvance,
  heroRest,
  nextHeroPage,
  useHeroAutoAdvance,
} from "./useHeroAutoAdvance";

let mockFocused = true;
jest.mock("expo-router", () => ({
  ...jest.requireActual("@/test-utils/expoRouterModule"),
  useIsFocused: () => mockFocused,
}));

/** The system's accessibility settings, read and changed as the app runs. */
const settings = { reduceMotion: false, screenReader: false };
const settingListeners = new Map<string, ((on: boolean) => void)[]>();
const changeSetting = (event: string, on: boolean) => {
  for (const listener of settingListeners.get(event) ?? []) listener(on);
};
const stubAccessibility = () => {
  settingListeners.clear();
  jest
    .spyOn(AccessibilityInfo, "isReduceMotionEnabled")
    .mockImplementation(async () => settings.reduceMotion);
  jest
    .spyOn(AccessibilityInfo, "isScreenReaderEnabled")
    .mockImplementation(async () => settings.screenReader);
  jest.spyOn(AccessibilityInfo, "addEventListener").mockImplementation(((
    event: string,
    listener: (on: boolean) => void,
  ) => {
    settingListeners.set(event, [
      ...(settingListeners.get(event) ?? []),
      listener,
    ]);
    return { remove: () => {} };
  }) as never);
};

const WIDTH = 400;

const setup = async (count = 3, resetKey = "a|b|c", loop = false) => {
  const scrollTo = jest.fn();
  const onMove = jest.fn();
  const rest = jest.fn();
  const hook = await renderHook(
    (props: { count: number; resetKey: string }) =>
      useHeroAutoAdvance({
        ...props,
        pageWidth: WIDTH,
        scrollTo,
        onMove,
        rest,
        loop,
      }),
    { initialProps: { count, resetKey } },
  );
  /** The moves from code the list has seen, as it hands them back. */
  const seen = (): number => onMove.mock.lastCall?.[0] ?? 0;
  return {
    scrollTo,
    rest,
    seen,
    result: hook.result,
    rerender: hook.rerender,
  };
};

const wait = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });

beforeEach(() => {
  jest.useFakeTimers();
  stubReactNative();
  mockFocused = true;
  settings.reduceMotion = false;
  settings.screenReader = false;
  stubAccessibility();
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("nextHeroPage", () => {
  it("moves on and wraps after the last page", async () => {
    expect(nextHeroPage(0, 3)).toBe(1);
    expect(nextHeroPage(2, 3)).toBe(0);
  });

  it("has nowhere to go with one page or none", async () => {
    expect(nextHeroPage(0, 1)).toBeNull();
    expect(nextHeroPage(0, 0)).toBeNull();
  });
});

describe("heroRest", () => {
  // [copy of C] A B C [copy of A]: page p in slot p + 1.
  it("takes a list resting on a copy to the page it shows", () => {
    const jump = (to: number) => ({ jump: to, slide: null });
    expect(heroRest(0, WIDTH, 3, true)).toEqual(jump(WIDTH * 3));
    expect(heroRest(WIDTH * 4, WIDTH, 3, true)).toEqual(jump(WIDTH));
  });

  it("leaves a list on a page's own slot", () => {
    expect(heroRest(WIDTH * 2, WIDTH, 3, true)).toBeNull();
    expect(heroRest(WIDTH * 2 + 0.4, WIDTH, 3, true)).toBeNull();
    expect(heroRest(0, WIDTH, 3, false)).toBeNull();
  });

  // Quick swipes on Android left the picture between two slides.
  it("slides a list that stopped between two pages to the nearer one", () => {
    expect(heroRest(WIDTH * 1.8, WIDTH, 3, true)).toEqual({
      jump: null,
      slide: WIDTH * 2,
    });
    expect(heroRest(WIDTH * 1.2, WIDTH, 3, false)).toEqual({
      jump: null,
      slide: WIDTH,
    });
  });

  it("near a copy, jumps to the same picture first and slides there", () => {
    expect(heroRest(20, WIDTH, 3, true)).toEqual({
      jump: WIDTH * 3 + 20,
      slide: WIDTH * 3,
    });
    expect(heroRest(WIDTH * 4 - 20, WIDTH, 3, true)).toEqual({
      jump: WIDTH - 20,
      slide: WIDTH,
    });
  });
});

describe("heroMayAdvance", () => {
  const free = {
    count: 3,
    held: false,
    focused: true,
    active: true,
    reduceMotion: false,
    screenReader: false,
  };

  it("advances only when nothing holds it", async () => {
    expect(heroMayAdvance(free)).toBe(true);
    expect(heroMayAdvance({ ...free, count: 1 })).toBe(false);
    expect(heroMayAdvance({ ...free, held: true })).toBe(false);
    expect(heroMayAdvance({ ...free, focused: false })).toBe(false);
    expect(heroMayAdvance({ ...free, active: false })).toBe(false);
    expect(heroMayAdvance({ ...free, reduceMotion: true })).toBe(false);
    expect(heroMayAdvance({ ...free, screenReader: true })).toBe(false);
  });
});

describe("useHeroAutoAdvance", () => {
  it("rests on a page for the dwell, then moves one page and wraps", async () => {
    const { scrollTo, result } = await setup();

    await wait(HOME_HERO_DWELL_MS - 1);
    expect(scrollTo).not.toHaveBeenCalled();
    await wait(1);
    expect(scrollTo).toHaveBeenLastCalledWith(1, true);
    expect(result.current.index).toBe(1);

    await wait(HOME_HERO_DWELL_MS);
    expect(scrollTo).toHaveBeenLastCalledWith(2, true);
    await wait(HOME_HERO_DWELL_MS);
    expect(scrollTo).toHaveBeenLastCalledWith(0, true);
  });

  it("holds while touched and waits a full dwell after the finger lifts", async () => {
    const { scrollTo, result } = await setup();

    await wait(HOME_HERO_DWELL_MS - 1000);
    await act(() => result.current.handlers.onTouchStart());
    await wait(HOME_HERO_DWELL_MS * 2);
    expect(scrollTo).not.toHaveBeenCalled();

    await act(() => result.current.handlers.onTouchEnd());
    await wait(HOME_HERO_DWELL_MS - 1);
    expect(scrollTo).not.toHaveBeenCalled();
    await wait(1);
    expect(scrollTo).toHaveBeenCalledWith(1, true);
  });

  it("holds through a drag and goes on from the page it lands on", async () => {
    const { scrollTo, seen, result } = await setup();

    await act(() => {
      result.current.scroll.began();
      // The scroll view takes the touch over and cancels it.
      result.current.handlers.onTouchCancel();
    });
    await wait(HOME_HERO_DWELL_MS * 2);
    expect(scrollTo).not.toHaveBeenCalled();

    await act(() => {
      result.current.scroll.ended(WIDTH * 1.6, seen());
      result.current.scroll.momentumBegan();
      result.current.scroll.settled(WIDTH * 2, seen());
    });
    expect(result.current.index).toBe(2);
    await wait(HOME_HERO_DWELL_MS);
    expect(scrollTo).toHaveBeenCalledWith(0, true);
  });

  it("stays still while the screen is away", async () => {
    mockFocused = false;
    const { scrollTo } = await setup();
    await wait(HOME_HERO_DWELL_MS * 3);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("stays still in the background and starts a new wait on return", async () => {
    const { scrollTo } = await setup();

    await wait(HOME_HERO_DWELL_MS - 1000);
    await act(() => emitAppState("background"));
    await wait(HOME_HERO_DWELL_MS * 2);
    expect(scrollTo).not.toHaveBeenCalled();

    await act(() => emitAppState("active"));
    await wait(HOME_HERO_DWELL_MS);
    expect(scrollTo).toHaveBeenCalledWith(1, true);
  });

  it("never moves by itself under Reduce Motion", async () => {
    settings.reduceMotion = true;
    const { scrollTo } = await setup();
    await wait(HOME_HERO_DWELL_MS * 3);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("stops when Reduce Motion is turned on while the app runs, and goes on when it is off", async () => {
    const { scrollTo } = await setup();
    await wait(HOME_HERO_DWELL_MS - 1000);
    await act(() => changeSetting("reduceMotionChanged", true));
    await wait(HOME_HERO_DWELL_MS * 2);
    expect(scrollTo).not.toHaveBeenCalled();

    await act(() => changeSetting("reduceMotionChanged", false));
    await wait(HOME_HERO_DWELL_MS);
    expect(scrollTo).toHaveBeenCalledWith(1, true);
  });

  it("never moves by itself while a screen reader runs", async () => {
    settings.screenReader = true;
    const { scrollTo } = await setup();
    await wait(HOME_HERO_DWELL_MS * 3);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("stops when a screen reader starts while the app runs", async () => {
    const { scrollTo } = await setup();
    await act(() => changeSetting("screenReaderChanged", true));
    await wait(HOME_HERO_DWELL_MS * 3);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("never moves with a single page", async () => {
    const { scrollTo } = await setup(1, "a");
    await wait(HOME_HERO_DWELL_MS * 3);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("starts a new set of pages from the first", async () => {
    const { scrollTo, result, rerender } = await setup();
    await wait(HOME_HERO_DWELL_MS);
    expect(result.current.index).toBe(1);

    await rerender({ count: 3, resetKey: "d|e|f" });
    expect(result.current.index).toBe(0);
    await wait(HOME_HERO_DWELL_MS);
    expect(scrollTo).toHaveBeenLastCalledWith(1, true);
  });

  // The new pages remount the list, which never sends the old touch's end.
  it("lets go of a hold left by a finger that was down when new pages came", async () => {
    const { scrollTo, result, rerender } = await setup();
    await act(() => {
      result.current.handlers.onTouchStart();
      result.current.scroll.began();
    });

    await rerender({ count: 3, resetKey: "d|e|f" });
    await wait(HOME_HERO_DWELL_MS);
    expect(scrollTo).toHaveBeenCalledWith(1, true);
  });

  // A looping list of three: [copy of C] A B C [copy of A], page p in slot p + 1.
  it("goes on forward from the last page to the first, ending on the first's own slot", async () => {
    const { scrollTo, result } = await setup(3, "a|b|c", true);
    await wait(HOME_HERO_DWELL_MS);
    await wait(HOME_HERO_DWELL_MS);
    expect(result.current.index).toBe(2);
    scrollTo.mockClear();

    await wait(HOME_HERO_DWELL_MS);
    // Unseen onto the copy of the last page, then on to the first.
    expect(scrollTo.mock.calls).toEqual([
      [0, false],
      [1, true],
    ]);
    expect(result.current.index).toBe(0);
  });

  it("asks a list a drag left with nothing to slide where it rests, and takes its page", async () => {
    const { rest, seen, result } = await setup(3, "a|b|c", true);
    await act(() => {
      result.current.scroll.began();
      // A hard drag past the first page stops on the copy of the last.
      result.current.scroll.ended(0, seen());
    });
    expect(rest).not.toHaveBeenCalled();

    await wait(HERO_END_SETTLE_MS);
    expect(rest).toHaveBeenCalledWith(seen());
    // The list took itself off the copy, onto the last page's own slot.
    await act(() => result.current.scroll.settled(WIDTH * 3, seen()));
    expect(result.current.index).toBe(2);
  });

  it("leaves a drag that slides on to its momentum's end", async () => {
    const { rest, seen, result } = await setup(3, "a|b|c", true);
    await act(() => {
      result.current.scroll.began();
      result.current.scroll.ended(WIDTH * 3.6, seen());
      result.current.scroll.momentumBegan();
    });
    await wait(HERO_END_SETTLE_MS);
    expect(rest).not.toHaveBeenCalled();

    // Past the last page, off the copy, on the first.
    await act(() => result.current.scroll.settled(WIDTH, seen()));
    expect(result.current.index).toBe(0);
  });

  it("drops a rest that a picked page overtook", async () => {
    const { seen, result } = await setup(3, "a|b|c", true);
    const before = seen();
    await act(() => result.current.select(1));

    await act(() => result.current.scroll.settled(WIDTH * 3, before));
    expect(result.current.index).toBe(1);
  });

  it("doesn't loop with one page or while a screen reader runs", async () => {
    expect((await setup(1, "a", true)).result.current.looped).toBe(false);

    settings.screenReader = true;
    const { result } = await setup(3, "a|b|c", true);
    await act(async () => {});
    expect(result.current.looped).toBe(false);
  });

  it("starts again from the first page when a screen reader turns on", async () => {
    const { result } = await setup(3, "a|b|c", true);
    await wait(HOME_HERO_DWELL_MS);
    expect(result.current.index).toBe(1);

    await act(async () => changeSetting("screenReaderChanged", true));
    expect(result.current.looped).toBe(false);
    expect(result.current.index).toBe(0);
  });

  it("moves to a picked page and waits there again", async () => {
    const { scrollTo, result } = await setup(3, "a|b|c", true);
    await wait(HOME_HERO_DWELL_MS - 1000);
    await act(() => result.current.select(2));
    expect(result.current.index).toBe(2);
    const calls = scrollTo.mock.calls.length;

    await wait(HOME_HERO_DWELL_MS - 1);
    expect(scrollTo).toHaveBeenCalledTimes(calls);
    await wait(1);
    expect(result.current.index).toBe(0);
  });

  it("jumps to a picked page under Reduce Motion", async () => {
    settings.reduceMotion = true;
    const { scrollTo, result } = await setup(3, "a|b|c", true);
    await act(async () => {});
    await act(() => result.current.select(1));
    expect(scrollTo.mock.calls).toEqual([[2, false]]);
  });
});
