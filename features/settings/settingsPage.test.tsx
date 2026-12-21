// Spec for app/(auth)/(account)/settings.tsx, here because Expo Router turns
// every file under app/ into a route.
import { fireEvent, render, screen } from "@testing-library/react-native";
import { type ReactNode, useState } from "react";
import { Alert, type AlertButton, View } from "react-native";

const mockLogout = jest.fn();
let mockShowHeader: (options: { headerRight: () => ReactNode }) => void;
const mockNavigation = {
  setOptions: (options: { headerRight: () => ReactNode }) =>
    mockShowHeader(options),
};

jest.mock("expo-router", () => ({ useNavigation: () => mockNavigation }));
jest.mock("@/providers/JellyfinProvider", () => ({
  useJellyfin: () => ({ logout: mockLogout }),
}));
jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => ({ push: jest.fn() }),
}));
jest.mock("@/providers/SyncPlayProvider", () => ({
  useSyncPlay: () => ({ available: false }),
}));
jest.mock("@/hooks/useMyNotifications", () => ({
  useMyNotifications: () => ({ supported: false, mine: undefined }),
}));
jest.mock("@/utils/atoms/settings", () => ({
  useSettings: () => ({ settings: {}, updateSettings: jest.fn() }),
}));
jest.mock("@/components/common/HeaderButton", () => {
  const { Pressable } = jest.requireActual("react-native");
  return { HeaderButton: Pressable };
});
jest.mock("@/features/settings/AppLanguageSelector", () => ({
  AppLanguageSelector: () => null,
}));
jest.mock("@/features/settings/QuickConnect", () => ({
  QuickConnect: () => null,
}));
jest.mock("@/features/settings/StorageSettings", () => ({
  StorageSettings: () => null,
}));
jest.mock("@/features/settings/UserInfo", () => ({ UserInfo: () => null }));

/** The page under the header it sets. */
function WithHeader({ children }: { children: ReactNode }) {
  const [header, setHeader] = useState<{ headerRight: () => ReactNode }>();
  mockShowHeader = setHeader;
  return (
    <View>
      {header?.headerRight()}
      {children}
    </View>
  );
}

test("Settings asks before logging out", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  const Settings = require("@/app/(auth)/(account)/settings").default;
  await render(
    <WithHeader>
      <Settings />
    </WithHeader>,
  );

  await fireEvent.press(screen.getByText("home.settings.log_out_button"));
  expect(alert).toHaveBeenCalledTimes(1);
  expect(mockLogout).not.toHaveBeenCalled();

  const buttons = alert.mock.calls[0][2] as AlertButton[];
  buttons.find((button) => button.style === "destructive")?.onPress?.();
  expect(mockLogout).toHaveBeenCalledTimes(1);
});
