import { fireEvent, render, screen } from "@testing-library/react-native";
import { AboutScreen } from "./AboutScreen";
import { LicensesScreen } from "./LicensesScreen";
import { LicenseTextScreen } from "./LicenseTextScreen";

const mockParams = jest.fn(() => ({}));
jest.mock("expo-router", () => ({
  ...jest.requireActual("@/test-utils/expoRouter").expoRouterModule,
  useLocalSearchParams: () => mockParams(),
}));
jest.mock("expo-router/react-navigation", () => ({
  ...jest.requireActual("@/test-utils/expoRouter").reactNavigationModule,
}));
const mockPush = jest.fn();
jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => ({ push: mockPush }),
}));

describe("the Streamyfin credit", () => {
  it("is on the open-source licences page and opens its licence", async () => {
    await render(<LicensesScreen />);

    await fireEvent.press(screen.getByText("Streamyfin"));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/settings/about/license",
      params: { key: "upstream" },
    });
  });

  it("says on that licence's page that Adafin is not affiliated", async () => {
    mockParams.mockReturnValue({ key: "upstream" });

    await render(<LicenseTextScreen />);

    expect(screen.getByText("adafin.about.upstream_note")).toBeTruthy();
    expect(
      screen.getByText("https://github.com/streamyfin/streamyfin"),
    ).toBeTruthy();
  });

  it("is not on About, which still says where the source and licences are", async () => {
    await render(<AboutScreen />);

    expect(screen.queryByText(/streamyfin/i)).toBeNull();
    expect(screen.getByText("github.com/adaresa/adafin-app")).toBeTruthy();
    expect(screen.getByText("adafin.about.app_license")).toBeTruthy();
    expect(screen.getByText("adafin.about.player_notice")).toBeTruthy();
    expect(screen.getByText("adafin.about.open_source_licenses")).toBeTruthy();
  });
});
