// Spec for app/(auth)/(account)/settings.tsx, here because Expo Router turns
// every file under app/ into a route.
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Alert, type AlertButton } from "react-native";
import Settings from "@/app/(auth)/(account)/settings";

const mockLogout = jest.fn();
const mockPush = jest.fn();
jest.mock(
  "expo-router/react-navigation",
  () => jest.requireActual("@/test-utils/expoRouter").reactNavigationModule,
);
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
jest.mock("@/features/settings/AppLanguageSelector", () => ({
  AppLanguageSelector: () => null,
}));
jest.mock("@/features/settings/QuickConnect", () => ({
  QuickConnect: () => null,
}));

test("Settings asks before logging out", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await render(<Settings />);

  await fireEvent.press(screen.getByText("home.settings.log_out_button"));
  expect(alert).toHaveBeenCalledTimes(1);
  expect(mockLogout).not.toHaveBeenCalled();

  const buttons = alert.mock.calls[0][2] as AlertButton[];
  buttons.find((button) => button.style === "destructive")?.onPress?.();
  expect(mockLogout).toHaveBeenCalledTimes(1);
});

// Short on purpose: a power-user option goes on the Advanced page instead.
test("Settings lists only the everyday pages, then Advanced, About and logging out", async () => {
  await render(<Settings />);

  expect(
    screen
      .getAllByText(
        /^(home\.settings|adafin)\..*(title|downloads|hide_libraries|log_out_button)$/,
      )
      .map((row) => row.props.children),
  ).toEqual([
    "home.settings.settings_title",
    "home.settings.playback_controls.title",
    "home.settings.audio_subtitles.title",
    "adafin.shell.downloads",
    "home.settings.other.hide_libraries",
    "home.settings.advanced.title",
    "adafin.about.title",
    "home.settings.log_out_button",
  ]);

  await fireEvent.press(screen.getByText("home.settings.advanced.title"));
  expect(mockPush).toHaveBeenCalledWith("/settings/advanced/page");
});
