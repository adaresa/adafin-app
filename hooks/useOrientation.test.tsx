import { renderHook, waitFor } from "@testing-library/react-native";
import { Dimensions } from "react-native";
import { useAppOrientation, useOrientation } from "./useOrientation";

const mockGetOrientationAsync = jest.fn();
const mockLockAsync = jest.fn(async (_lock: number) => {});
const mockUnlockAsync = jest.fn(async () => {});
const mockDevice = { modelId: "iPhone18,1" as string | null };

jest.mock("expo-device", () => ({
  get modelId() {
    return mockDevice.modelId;
  },
}));

jest.mock("@/packages/expo-screen-orientation", () => {
  const actual = jest.requireActual("expo-screen-orientation");
  return {
    Orientation: actual.Orientation,
    OrientationLock: actual.OrientationLock,
    getOrientationAsync: () => mockGetOrientationAsync(),
    addOrientationChangeListener: () => ({ remove: () => {} }),
    lockAsync: (lock: number) => mockLockAsync(lock),
    unlockAsync: () => mockUnlockAsync(),
  };
});

const { Orientation, OrientationLock } = jest.requireActual(
  "expo-screen-orientation",
);

const PORTRAIT_WINDOW = { width: 440, height: 956, scale: 3, fontScale: 1 };
const LANDSCAPE_WINDOW = { width: 956, height: 440, scale: 3, fontScale: 1 };

describe("useOrientation", () => {
  let windowSpy: jest.SpyInstance;

  beforeEach(() => {
    mockGetOrientationAsync.mockReset();
    windowSpy = jest.spyOn(Dimensions, "get");
  });

  afterEach(() => {
    windowSpy.mockRestore();
  });

  // The native module has no orientation to report until it has seen one, and
  // a simulator that is never rotated stays there. Treating that as landscape
  // gave the movie page its short landscape header on an upright phone.
  test("reads an unknown orientation from the shape of the window", async () => {
    windowSpy.mockReturnValue(PORTRAIT_WINDOW);
    mockGetOrientationAsync.mockResolvedValue(Orientation.UNKNOWN);

    const { result } = await renderHook(() => useOrientation());
    await waitFor(() => expect(mockGetOrientationAsync).toHaveBeenCalled());

    expect(result.current.orientation).toBe(OrientationLock.PORTRAIT_UP);
  });

  test("still reads an unknown orientation as landscape in a wide window", async () => {
    windowSpy.mockReturnValue(LANDSCAPE_WINDOW);
    mockGetOrientationAsync.mockResolvedValue(Orientation.UNKNOWN);

    const { result } = await renderHook(() => useOrientation());
    await waitFor(() => expect(mockGetOrientationAsync).toHaveBeenCalled());

    expect(result.current.orientation).toBe(OrientationLock.LANDSCAPE);
  });

  // The answer arrives a render after mount: a page that sizes itself by the
  // orientation should not open in the wrong layout while it waits.
  test("starts from the shape of the window, before the module answers", async () => {
    windowSpy.mockReturnValue(PORTRAIT_WINDOW);
    mockGetOrientationAsync.mockReturnValue(new Promise(() => {}));

    const { result } = await renderHook(() => useOrientation());

    expect(result.current.orientation).toBe(OrientationLock.PORTRAIT_UP);
  });

  test("keeps the orientation the module reports", async () => {
    windowSpy.mockReturnValue(PORTRAIT_WINDOW);
    mockGetOrientationAsync.mockResolvedValue(Orientation.LANDSCAPE_LEFT);

    const { result } = await renderHook(() => useOrientation());

    await waitFor(() =>
      expect(result.current.orientation).toBe(OrientationLock.LANDSCAPE_LEFT),
    );
  });
});

describe("the app's own orientation", () => {
  let screenSpy: jest.SpyInstance;
  const onScreen = (width: number, height: number) =>
    screenSpy.mockReturnValue({ width, height, scale: 3, fontScale: 1 });

  beforeEach(() => {
    mockGetOrientationAsync.mockReset();
    mockGetOrientationAsync.mockResolvedValue(Orientation.PORTRAIT_UP);
    mockLockAsync.mockClear();
    mockUnlockAsync.mockClear();
    mockDevice.modelId = "iPhone18,1";
    screenSpy = jest.spyOn(Dimensions, "get");
  });

  afterEach(() => {
    screenSpy.mockRestore();
  });

  test("holds a phone upright, even one opened sideways", async () => {
    onScreen(956, 440);

    await renderHook(() => useAppOrientation());

    expect(mockLockAsync.mock.calls).toEqual([[OrientationLock.PORTRAIT_UP]]);
    expect(mockUnlockAsync).not.toHaveBeenCalled();
  });

  test("lets a tablet turn", async () => {
    mockDevice.modelId = null;
    onScreen(800, 1280);

    await renderHook(() => useAppOrientation());

    expect(mockUnlockAsync).toHaveBeenCalledTimes(1);
    expect(mockLockAsync).not.toHaveBeenCalled();
  });

  // The app is an iPhone app, so an iPad gives it a phone's screen size.
  test("lets an iPad turn, though it reports a phone's size", async () => {
    mockDevice.modelId = "iPad16,3";
    onScreen(440, 956);

    await renderHook(() => useAppOrientation());

    expect(mockUnlockAsync).toHaveBeenCalledTimes(1);
    expect(mockLockAsync).not.toHaveBeenCalled();
  });

  test("a video set to follow the phone may turn, and closing it stands the app up again", async () => {
    onScreen(440, 956);
    const { result } = await renderHook(() => useOrientation());

    await result.current.lockOrientation(OrientationLock.DEFAULT);
    expect(mockUnlockAsync).toHaveBeenCalledTimes(1);

    await result.current.restoreOrientation();
    expect(mockLockAsync.mock.calls).toEqual([[OrientationLock.PORTRAIT_UP]]);
  });
});
