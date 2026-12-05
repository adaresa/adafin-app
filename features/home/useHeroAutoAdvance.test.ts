import { act, renderHook } from "@testing-library/react-native";
import {
  AccessibilityInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { HOME_HERO_DWELL_MS } from "@/constants/Home";
import { emitAppState, stubReactNative } from "@/test-utils/reactNative";
import {
  heroMayAdvance,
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

const setup = async (count = 3, resetKey = "a|b|c") => {
  const scrollTo = jest.fn();
  const hook = await renderHook(
    (props: { count: number; resetKey: string }) =>
      useHeroAutoAdvance({ ...props, pageWidth: WIDTH, scrollTo }),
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
    expect(scrollTo).toHaveBeenLastCalledWith(1);
    expect(result.current.index).toBe(1);

    await wait(HOME_HERO_DWELL_MS);
    expect(scrollTo).toHaveBeenLastCalledWith(2);
    await wait(HOME_HERO_DWELL_MS);
    expect(scrollTo).toHaveBeenLastCalledWith(0);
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
    expect(scrollTo).toHaveBeenCalledWith(1);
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
    expect(scrollTo).toHaveBeenCalledWith(0);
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
    expect(scrollTo).toHaveBeenCalledWith(1);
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
    expect(scrollTo).toHaveBeenCalledWith(1);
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
    expect(scrollTo).toHaveBeenLastCalledWith(1);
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
    expect(scrollTo).toHaveBeenCalledWith(1);
  });
});
