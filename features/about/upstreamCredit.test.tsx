import { fireEvent, render, screen } from "@testing-library/react-native";
import { AboutScreen } from "./AboutScreen";
import { LicensesScreen } from "./LicensesScreen";

jest.mock("expo-router", () => ({
  ...jest.requireActual("@/test-utils/expoRouter").expoRouterModule,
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

  it("is not on About, which still says where the source and licences are", async () => {
    await render(<AboutScreen />);

    expect(screen.queryByText(/streamyfin/i)).toBeNull();
    expect(screen.getByText("github.com/adaresa/adafin-app")).toBeTruthy();
    expect(screen.getByText("adafin.about.app_license")).toBeTruthy();
    expect(screen.getByText("adafin.about.player_notice")).toBeTruthy();
    expect(screen.getByText("adafin.about.open_source_licenses")).toBeTruthy();
  });
});
