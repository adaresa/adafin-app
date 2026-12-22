import { act, render, renderHook, screen } from "@testing-library/react-native";
import { Provider } from "jotai";
import { Dimensions, Platform } from "react-native";
import {
  ORIENTATION_COVER_DRAW_MS,
  ORIENTATION_COVER_LIMIT_MS,
  ORIENTATION_COVER_SETTLE_MS,
} from "@/constants/Values";
import { useOrientation } from "@/hooks/useOrientation";
import { OrientationLock } from "@/packages/expo-screen-orientation";
import { orientationCoverAtom } from "@/utils/atoms/orientationCover";
import { store } from "@/utils/store";
import { OrientationCover } from "./OrientationCover";

const SIDEWAYS = { width: 874, height: 402, scale: 3, fontScale: 1 };
const UPRIGHT = { width: 402, height: 874, scale: 3, fontScale: 1 };
const mockLockAsync = jest.fn(async (_lock: number) => {});
const mockSizes = { window: SIDEWAYS, screen: SIDEWAYS };

jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockSizes.window,
}));
type Fade = { done: (finished: boolean) => void; delay: number };

// The shared double lands every animation at once; the wait is what counts here.
jest.mock("react-native-reanimated", () => {
  const { useState } = jest.requireActual("react");
  const makeValue = () => {
    let running: ReturnType<typeof setTimeout> | undefined;
    return {
      get: () => 1,
      set: ({ done, delay }: Fade) => {
        clearTimeout(running);
        running = setTimeout(() => done(true), delay);
      },
    };
  };
  return {
    ...jest.requireActual("@/test-utils/reanimated").reanimatedModule,
    useSharedValue: () => useState(makeValue)[0],
    withTiming: (_to: number, _config: object, done: Fade["done"]) => ({
      done,
    }),
    withDelay: (delay: number, fade: object, reduceMotion: string) => ({
      ...fade,
      // Reduce Motion skips a delay that does not ask to be kept.
      delay: reduceMotion === "never" ? delay : 0,
    }),
  };
});
jest.mock("expo-device", () => ({ modelId: "iPhone18,1" }));
jest.mock("@/packages/expo-screen-orientation", () => ({
  Orientation: {},
  OrientationLock: { DEFAULT: 0, PORTRAIT_UP: 3, LANDSCAPE: 5 },
  getOrientationAsync: () => new Promise(() => {}),
  addOrientationChangeListener: () => ({ remove: () => {} }),
  lockAsync: (lock: number) => mockLockAsync(lock),
  unlockAsync: async () => {},
}));

const page = () => (
  <Provider store={store}>
    <OrientationCover />
  </Provider>
);
const cover = () => screen.queryByTestId("orientation-cover");
const pass = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

/** Closes a video over the page. */
const closeVideo = async () => {
  // The page last: `screen` is whatever rendered last.
  const { result } = await renderHook(() => useOrientation());
  const view = await render(page());
  await act(async () => result.current.coverUntilUpright());
  return { view, player: result.current };
};

beforeEach(() => {
  jest.useFakeTimers();
  mockLockAsync.mockClear();
  mockSizes.window = SIDEWAYS;
  mockSizes.screen = SIDEWAYS;
  store.set(orientationCoverAtom, false);
  jest
    .spyOn(Dimensions, "get")
    .mockImplementation((of) => mockSizes[of as "window" | "screen"]);
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test("covers a sideways page until it is upright and laid out", async () => {
  const { view } = await closeVideo();
  expect(cover()).toBeOnTheScreen();

  mockSizes.window = UPRIGHT;
  await view.rerender(page());
  await pass(ORIENTATION_COVER_SETTLE_MS - 1);
  expect(cover()).toBeOnTheScreen();
  await pass(1);
  expect(cover()).toBeNull();
});

test("lifts from a page that never turns upright", async () => {
  await closeVideo();

  await pass(ORIENTATION_COVER_LIMIT_MS - 1);
  expect(cover()).toBeOnTheScreen();
  await pass(1);
  expect(cover()).toBeNull();
});

test("lifts for the next video", async () => {
  const { player } = await closeVideo();

  await act(async () => player.lockOrientation(OrientationLock.LANDSCAPE));

  expect(cover()).toBeNull();
});

test("turns the page only once the cover is drawn", async () => {
  const { player } = await closeVideo();

  await act(async () => void player.restoreOrientation());
  expect(mockLockAsync).not.toHaveBeenCalled();
  await pass(ORIENTATION_COVER_DRAW_MS);

  expect(mockLockAsync.mock.calls).toEqual([[OrientationLock.PORTRAIT_UP]]);
});

test("does not turn the next video that opens before the cover is drawn", async () => {
  const { player } = await closeVideo();

  await act(async () => void player.restoreOrientation());
  await act(async () => player.lockOrientation(OrientationLock.LANDSCAPE));
  await pass(ORIENTATION_COVER_DRAW_MS);

  expect(mockLockAsync.mock.calls).toEqual([[OrientationLock.LANDSCAPE]]);
});

// JavaScript held up past the limit hears of the lift before its own timer.
test("still turns the page when the cover lifted meanwhile", async () => {
  const { player } = await closeVideo();

  await act(async () => void player.restoreOrientation());
  await act(async () => store.set(orientationCoverAtom, false));
  await pass(ORIENTATION_COVER_DRAW_MS);

  expect(mockLockAsync.mock.calls).toEqual([[OrientationLock.PORTRAIT_UP]]);
});

test("leaves an upright page alone", async () => {
  mockSizes.window = UPRIGHT;
  mockSizes.screen = UPRIGHT;

  await closeVideo();

  expect(cover()).toBeNull();
});

test("leaves a wide half of an upright split screen alone", async () => {
  jest.replaceProperty(Platform, "OS", "android");
  mockSizes.window = { ...SIDEWAYS, width: 402, height: 380 };
  mockSizes.screen = UPRIGHT;

  await closeVideo();

  expect(cover()).toBeNull();
});

test("leaves a tablet alone", async () => {
  mockSizes.window = { ...SIDEWAYS, width: 1280, height: 800 };
  mockSizes.screen = mockSizes.window;

  await closeVideo();

  expect(cover()).toBeNull();
});
