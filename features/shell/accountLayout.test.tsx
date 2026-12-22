import { fireEvent, render, screen } from "@testing-library/react-native";
import AccountLayout from "@/app/(auth)/(account)/_layout";
import { stubReactNative } from "@/test-utils/reactNative";

const mockBack = jest.fn();
jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => ({ back: mockBack }),
}));
// Draws the left button of the settings page, first in the sheet or pushed.
let mockRoutes: { key: string }[] = [];
jest.mock("expo-router", () => {
  const Stack = ({
    screenOptions,
  }: {
    screenOptions: (props: object) => { headerLeft?: () => React.ReactNode };
  }) =>
    screenOptions({
      navigation: { getState: () => ({ routes: mockRoutes }) },
      route: { key: "settings" },
    }).headerLeft?.() ?? null;
  Stack.Screen = () => null;
  return { Stack };
});

beforeEach(() => stubReactNative({ OS: "ios" }));
afterEach(() => stubReactNative());

test("a page a link opened can be closed on an iPhone", async () => {
  mockRoutes = [{ key: "settings" }];
  await render(<AccountLayout />);

  await fireEvent.press(screen.getByRole("button", { name: "common.close" }));

  expect(mockBack).toHaveBeenCalled();
});

test("a page opened from the sheet keeps the system's back button", async () => {
  mockRoutes = [{ key: "account" }, { key: "settings" }];
  await render(<AccountLayout />);

  expect(screen.queryByRole("button")).toBeNull();
});
