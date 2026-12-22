// Spec for the header of app/(auth)/(tabs)/(search)/_layout.tsx, here because
// Expo Router turns every file under app/ into a route.
import { render } from "@testing-library/react-native";
import type { ReactNode } from "react";

type Options = Record<string, unknown>;

const mockScreens: Record<string, Options> = {};

jest.mock("expo-router", () => {
  const Stack = ({
    screenOptions,
    children,
  }: {
    screenOptions: Options;
    children: ReactNode;
  }) => {
    mockScreens.stack = screenOptions;
    return children;
  };
  Stack.Screen = ({ name, options }: { name: string; options: Options }) => {
    mockScreens[name] = options;
    return null;
  };
  return { Stack };
});
jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);
jest.mock("@/features/search/systemSearchField", () => ({
  USES_SYSTEM_SEARCH_FIELD: true,
}));
jest.mock("@/features/shell/AccountButton", () => ({
  AccountButton: () => null,
}));

// iOS 26 keeps an empty native bar over the title the page draws, and the
// stack's dark scrim behind that bar hid it.
test("nothing is drawn over Search's title on iOS 26", async () => {
  const SearchLayout = require("@/app/(auth)/(tabs)/(search)/_layout").default;
  await render(<SearchLayout />);

  expect(mockScreens.stack.headerBackground).toBeDefined();
  const root = { ...mockScreens.stack, ...mockScreens.index };
  expect(root.headerTransparent).toBe(true);
  expect(root.headerBackground).toBeUndefined();
});
