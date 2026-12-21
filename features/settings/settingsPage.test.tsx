// Spec for app/(auth)/(account)/settings.tsx, here because Expo Router turns
// every file under app/ into a route.
import { fireEvent, render, screen } from "@testing-library/react-native";
import { type ReactNode, useState } from "react";
import { Alert, type AlertButton, View } from "react-native";

const mockLogout = jest.fn();
const mockPush = jest.fn();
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
  default: () => ({ push: mockPush }),
}));
jest.mock("@/hooks/useMyNotifications", () => ({
  useMyNotifications: () => ({ supported: false, mine: undefined }),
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

// Short on purpose: a power-user option goes on the Advanced page instead.
test("Settings lists only the everyday pages, then Advanced and About", async () => {
  const Settings = require("@/app/(auth)/(account)/settings").default;
  await render(<Settings />);

  expect(
    screen
      .getAllByText(
        /^(home\.settings|adafin)\..*\.(title|download_settings|hide_libraries)$/,
      )
      .map((row) => row.props.children),
  ).toEqual([
    "home.settings.playback_controls.title",
    "home.settings.audio_subtitles.title",
    "adafin.shell.download_settings",
    "home.settings.other.hide_libraries",
    "home.settings.advanced.title",
    "adafin.about.title",
  ]);

  await fireEvent.press(screen.getByText("home.settings.advanced.title"));
  expect(mockPush).toHaveBeenCalledWith("/settings/advanced/page");
});
