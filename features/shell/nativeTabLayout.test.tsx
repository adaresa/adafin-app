// Spec for the native tabs half of app/(auth)/(tabs)/_layout.tsx.
import { render } from "@testing-library/react-native";
import { Platform } from "react-native";

const mockTabs = jest.fn(() => null);
let mockSegments: string[] = [];
const mockRedirect = jest.fn((_props: object) => null);
jest.mock("expo-router", () => ({
  Redirect: (props: object) => mockRedirect(props),
  Stack: () => null,
  useSegments: () => mockSegments,
}));
jest.mock("@/components/tv/TVNavBar", () => ({ TVNavBar: () => null }));
jest.mock("expo-router/native-tabs", () => {
  const Trigger = Object.assign(() => null, {
    Label: () => null,
    Icon: () => null,
  });
  return { NativeTabs: Object.assign(() => mockTabs(), { Trigger }) };
});
jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => ({ replace: jest.fn() }),
}));
jest.mock("@/hooks/useAdaFinSession", () => ({
  useAdaFinSession: () => true,
}));
jest.mock("@/features/shell/offlineStart", () => ({
  useOfflineStart: () => {},
}));
jest.mock("@/utils/atoms/settings", () => ({
  useSettings: () => ({ settings: {} }),
}));
jest.mock("@/features/music/MiniPlayerBar", () => ({
  MiniPlayerBar: () => null,
}));
jest.mock("@/features/shell/MiniBarScrim", () => ({
  MiniBarScrim: () => null,
}));
jest.mock("@/features/remote/RemoteBar", () => ({ RemoteBar: () => null }));
jest.mock("@/features/remote/LeftVideoBar", () => ({
  LeftVideoBar: () => null,
}));
jest.mock("@/features/remote/RemoteWatcher", () => ({
  RemoteWatcher: () => null,
}));
jest.mock("@/features/music/MusicPlaybackEngine", () => ({
  MusicPlaybackEngine: () => null,
}));

let TabLayout: () => React.ReactElement;
beforeAll(() => {
  jest.replaceProperty(Platform, "OS", "ios");
  TabLayout = require("@/app/(auth)/(tabs)/_layout").default;
});
afterAll(() => jest.restoreAllMocks());

test("the group itself goes to Home, and then the tabs show", async () => {
  mockSegments = ["(auth)", "(tabs)"];
  const { rerender } = await render(<TabLayout />);
  expect(mockRedirect).toHaveBeenCalledWith({ href: "/(auth)/(tabs)/(home)" });
  expect(mockTabs).not.toHaveBeenCalled();

  mockSegments = ["(auth)", "(tabs)", "(home)"];
  await rerender(<TabLayout />);
  expect(mockTabs).toHaveBeenCalled();
});

// Opening a page drew the tab bar and every page under it again.
test("going to another page leaves the tabs undrawn", async () => {
  mockSegments = ["(auth)", "(tabs)", "(home)"];
  const { rerender } = await render(<TabLayout />);
  mockTabs.mockClear();
  mockSegments = ["(auth)", "(tabs)", "(home)", "items", "page"];
  await rerender(<TabLayout />);
  expect(mockTabs).not.toHaveBeenCalled();
});
