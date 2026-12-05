import { act, renderHook } from "@testing-library/react-native";
import {
  AccessibilityInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { HOME_HERO_DWELL_MS } from "@/constants/Home";
import { emitAppState, stubReactNative } from "@/test-utils/reactNative";
import {
  heroLoopJump,
  heroMayAdvance,
  heroPageAt,
  heroSlot,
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

const momentumAt = (x: number) =>
  ({
    nativeEvent: { contentOffset: { x, y: 0 } },
  }) as NativeSyntheticEvent<NativeScrollEvent>;

const setup = async (count = 3, resetKey = "a|b|c", loop = false) => {
  const scrollTo = jest.fn();
  const hook = await renderHook(
    (props: { count: number; resetKey: string }) =>
      useHeroAutoAdvance({ ...props, pageWidth: WIDTH, scrollTo, loop }),
    { initialProps: { count, resetKey } },
  );
  return { scrollTo, result: hook.result, rerender: hook.rerender };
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

describe("A looping hero's list", () => {
  // [copy of C] A B C [copy of A]: page p in slot p + 1.
  test("goes on to the copy past either end, so it keeps its direction", () => {
    expect(heroSlot(2, 0, 3, true)).toBe(4);
    expect(heroSlot(0, 2, 3, true)).toBe(0);
    expect(heroSlot(0, 1, 3, true)).toBe(2);
    expect(heroSlot(2, 1, 3, true)).toBe(2);
  });

  test("with two pages, always goes forward", () => {
    expect(heroSlot(0, 1, 2, true)).toBe(2);
    expect(heroSlot(1, 0, 2, true)).toBe(3);
  });

  test("reads a copy as the page it shows", () => {
    expect(heroPageAt(0, WIDTH, 3, true)).toBe(2);
    expect(heroPageAt(WIDTH, WIDTH, 3, true)).toBe(0);
    expect(heroPageAt(WIDTH * 4, WIDTH, 3, true)).toBe(0);
  });

  test("jumps from a copy to the page it shows, and stays on a page's own slot", () => {
    expect(heroLoopJump(0, 3)).toBe(3);
    expect(heroLoopJump(4, 3)).toBe(1);
    expect(heroLoopJump(2, 3)).toBeNull();
  });

  test("a plain list goes straight to the page", () => {
    expect(heroSlot(2, 0, 3, false)).toBe(0);
    expect(heroPageAt(WIDTH * 2, WIDTH, 3, false)).toBe(2);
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
    const { scrollTo, result } = await setup();

    await act(() => {
      result.current.handlers.onScrollBeginDrag();
      // The scroll view takes the touch over and cancels it.
      result.current.handlers.onTouchCancel();
    });
    await wait(HOME_HERO_DWELL_MS * 2);
    expect(scrollTo).not.toHaveBeenCalled();

    await act(() => {
      result.current.handlers.onScrollEndDrag();
      result.current.handlers.onMomentumScrollEnd(momentumAt(WIDTH * 2));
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
      result.current.handlers.onScrollBeginDrag();
    });

    await rerender({ count: 3, resetKey: "d|e|f" });
    await wait(HOME_HERO_DWELL_MS);
    expect(scrollTo).toHaveBeenCalledWith(1, true);
  });

  it("goes on forward from the last page to the first when it loops", async () => {
    const { scrollTo, result } = await setup(3, "a|b|c", true);
    await wait(HOME_HERO_DWELL_MS);
    await wait(HOME_HERO_DWELL_MS);
    expect(scrollTo).toHaveBeenLastCalledWith(3, true);
    expect(result.current.index).toBe(2);

    await wait(HOME_HERO_DWELL_MS);
    expect(scrollTo).toHaveBeenLastCalledWith(4, true);
    expect(result.current.index).toBe(0);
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
    // From the first to the last: back across the seam, onto the copy.
    await act(() => result.current.select(2));
    expect(scrollTo).toHaveBeenLastCalledWith(0, true);
    expect(result.current.index).toBe(2);

    await wait(HOME_HERO_DWELL_MS - 1);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    await wait(1);
    expect(scrollTo).toHaveBeenLastCalledWith(4, true);
  });

  it("jumps to a picked page under Reduce Motion", async () => {
    settings.reduceMotion = true;
    const { scrollTo, result } = await setup(3, "a|b|c", true);
    await act(async () => {});
    await act(() => result.current.select(1));
    expect(scrollTo).toHaveBeenLastCalledWith(2, false);
  });
});
