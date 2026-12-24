// Spec for the Android TV half of app/(auth)/(tabs)/_layout.tsx.
import { render } from "@testing-library/react-native";
import { Platform } from "react-native";

const mockBar = jest.fn((_props: object) => null);
const mockStack = jest.fn(() => null);
let mockSegments: string[] = [];
jest.mock("@/components/tv/TVNavBar", () => ({
  TVNavBar: (props: object) => mockBar(props),
}));
jest.mock("expo-router", () => ({
  Redirect: () => null,
  Stack: () => mockStack(),
  useSegments: () => mockSegments,
}));
jest.mock("expo-router/native-tabs", () => ({ NativeTabs: () => null }));
jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => ({ replace: jest.fn() }),
}));
jest.mock("@/hooks/useAdaFinSession", () => ({
  useAdaFinSession: () => false,
}));
jest.mock("@/features/shell/offlineStart", () => ({
  useOfflineStart: () => {},
}));
jest.mock("@/utils/atoms/settings", () => ({
  useSettings: () => ({ settings: {} }),
}));

let TabLayout: () => React.ReactElement;
beforeAll(() => {
  jest.spyOn(Platform, "isTV", "get").mockReturnValue(true);
  jest.replaceProperty(Platform, "OS", "android");
  TabLayout = require("@/app/(auth)/(tabs)/_layout").default;
});
afterAll(() => jest.restoreAllMocks());

test("under a panel the bar stays as its page left it, out of reach", async () => {
  mockSegments = ["(auth)", "(tabs)", "(search)"];
  const { rerender } = await render(<TabLayout />);
  expect(mockBar).toHaveBeenLastCalledWith(
    expect.objectContaining({
      activeTabKey: "(search)",
      hidden: false,
      covered: false,
    }),
  );

  mockSegments = ["(auth)", "(tabs)", "(search)", "seerr", "page"];
  await rerender(<TabLayout />);
  mockSegments = ["(auth)", "tv-request-modal"];
  await rerender(<TabLayout />);
  expect(mockBar).toHaveBeenLastCalledWith(
    expect.objectContaining({
      activeTabKey: "(search)",
      hidden: true,
      covered: true,
    }),
  );
});

// A page opened or closed drew every page under it again.
test("going to another page leaves the pages undrawn", async () => {
  mockSegments = ["(auth)", "(tabs)", "(search)"];
  const { rerender } = await render(<TabLayout />);
  mockStack.mockClear();
  mockSegments = ["(auth)", "(tabs)", "(search)", "seerr", "page"];
  await rerender(<TabLayout />);
  expect(mockBar).toHaveBeenLastCalledWith(
    expect.objectContaining({ hidden: true }),
  );
  expect(mockStack).not.toHaveBeenCalled();
});
