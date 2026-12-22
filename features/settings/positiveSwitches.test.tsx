// Saved as "hide" and "disable", shown as what is on.
import { fireEvent, render, screen } from "@testing-library/react-native";
import { stubReactNative } from "@/test-utils/reactNative";
import { GestureControls } from "./GestureControls";
import { PlayerBehaviorSettings } from "./PlayerBehaviorSettings";

const mockUpdateSettings = jest.fn();
jest.mock("@/utils/atoms/settings", () => ({
  ...jest.requireActual("@/utils/atoms/settingsSchema"),
  VideoPlayer: { MPV: 0, Native: 1 },
  getActiveVideoPlayer: () => 0,
  useSettings: () => ({
    settings: jest.requireActual("@/utils/atoms/settingsSchema").defaultValues,
    updateSettings: mockUpdateSettings,
    pluginSettings: {},
  }),
}));

jest.mock("@/components/PlatformDropdown", () => ({
  PlatformDropdown: () => null,
}));

beforeEach(() => stubReactNative({ OS: "android" }));
afterEach(() => stubReactNative());

test.each([
  [
    "home.settings.gesture_controls.volume_slider",
    GestureControls,
    { hideVolumeSlider: true },
  ],
  [
    "home.settings.gesture_controls.brightness_slider",
    GestureControls,
    { hideBrightnessSlider: true },
  ],
  [
    "home.settings.other.haptic_feedback",
    PlayerBehaviorSettings,
    { disableHapticFeedback: true },
  ],
] as const)("a tap on %s turns it off", async (title, Section, saved) => {
  await render(<Section />);

  await fireEvent.press(screen.getByText(title));

  expect(mockUpdateSettings).toHaveBeenCalledWith(saved);
});
