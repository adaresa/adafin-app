import { fireEvent, render, screen } from "@testing-library/react-native";
import { PluginSettings } from "./PluginSettings";

const mockSettings: Record<string, unknown> = {};

jest.mock(
  "@/hooks/useAppRouter",
  () => jest.requireActual("@/test-utils/stubModules").appRouterModule,
);
jest.mock("@/utils/atoms/settings", () => ({
  useSettings: () => ({ settings: mockSettings, updateSettings: jest.fn() }),
}));

test("lists the plugins in use, and the rest one tap further in", async () => {
  mockSettings.seerrServerUrl = "https://seerr.example.com";
  mockSettings.useKefinTweaks = false;
  await render(<PluginSettings />);

  expect(screen.getByText("Seerr")).toBeTruthy();
  expect(screen.queryByText("Marlin Search")).toBeNull();
  expect(screen.queryByText("KefinTweaks")).toBeNull();

  await fireEvent.press(
    screen.getByText("home.settings.plugins.more_services"),
  );
  for (const name of ["Seerr", "Streamystats", "Marlin Search", "KefinTweaks"])
    expect(screen.getByText(name)).toBeTruthy();
  expect(screen.queryByText("home.settings.plugins.more_services")).toBeNull();
});
