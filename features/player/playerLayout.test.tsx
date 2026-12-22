import { act, render } from "@testing-library/react-native";
import { AppState } from "react-native";
import Layout from "@/app/(auth)/player/_layout";
import { OrientationLock } from "@/packages/expo-screen-orientation.tv";

const mockLockOrientation = jest.fn();
const mockRestoreOrientation = jest.fn();
const mockSettings = { defaultVideoOrientation: 0 };

jest.mock("@/hooks/useOrientation", () => ({
  useOrientation: () => ({
    lockOrientation: mockLockOrientation,
    restoreOrientation: mockRestoreOrientation,
  }),
}));
jest.mock("@/utils/atoms/settings", () => ({
  useSettings: () => ({ settings: mockSettings }),
}));
jest.mock("react-native-edge-to-edge", () => ({ SystemBars: () => null }));
jest.mock("expo-router", () => {
  const Stack = () => null;
  Stack.Screen = () => null;
  return { Stack };
});

/** Opens the player, leaves the app and comes back. */
const openAndReturn = async () => {
  const listen = jest.spyOn(AppState, "addEventListener");
  await render(<Layout />);
  const changed = listen.mock.calls.find(([event]) => event === "change")?.[1];
  await act(async () => {
    changed?.("background");
    changed?.("active");
  });
};

beforeEach(() => {
  mockLockOrientation.mockClear();
});
afterEach(() => {
  jest.restoreAllMocks();
});

test("lets a video follow the phone, and keeps a turn made with the button after leaving the app", async () => {
  mockSettings.defaultVideoOrientation = OrientationLock.DEFAULT;

  await openAndReturn();

  expect(mockLockOrientation.mock.calls).toEqual([[OrientationLock.DEFAULT]]);
});

test("locks a video set to landscape again after leaving the app", async () => {
  mockSettings.defaultVideoOrientation = OrientationLock.LANDSCAPE;

  await openAndReturn();

  expect(mockLockOrientation.mock.calls).toEqual([
    [OrientationLock.LANDSCAPE],
    [OrientationLock.LANDSCAPE],
  ]);
});
