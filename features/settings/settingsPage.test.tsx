// Spec for app/(auth)/(account)/settings.tsx, here because Expo Router turns
// every file under app/ into a route.
import { fireEvent, render, screen } from "@testing-library/react-native";
import Settings from "@/app/(auth)/(account)/settings";

const mockPush = jest.fn();
jest.mock(
  "expo-router/react-navigation",
  () => jest.requireActual("@/test-utils/expoRouter").reactNavigationModule,
);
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

// Short on purpose: a power-user option goes on the Advanced page instead.
test("Settings lists only the everyday pages, then Advanced and About", async () => {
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
    "home.settings.advanced.title",
    "adafin.about.title",
  ]);

  await fireEvent.press(screen.getByText("home.settings.advanced.title"));
  expect(mockPush).toHaveBeenCalledWith("/settings/advanced/page");
});
