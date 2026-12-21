import { render, screen } from "@testing-library/react-native";
import { AppearanceSettings } from "./AppearanceSettings";

jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => ({ push: jest.fn() }),
}));
jest.mock("@/utils/atoms/settings", () => ({
  useSettings: () => ({
    settings: jest.requireActual("@/utils/atoms/settingsSchema").defaultValues,
    updateSettings: jest.fn(),
    pluginSettings: undefined,
  }),
}));

describe("AppearanceSettings", () => {
  test("offers no switch the phone's Home does not read", async () => {
    await render(<AppearanceSettings />);

    expect(
      screen.getByText("home.settings.appearance.use_episode_images_next_up"),
    ).toBeTruthy();
    expect(screen.queryByText(/hero_carousel/)).toBeNull();
    expect(screen.queryByText(/merge_next_up/)).toBeNull();
  });
});
