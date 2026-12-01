import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

// The real flags: test-utils/unitSetup.ts turns every one on for upstream's specs.
jest.unmock("@/adafin/features");

// Neither module is linked into the app while its feature is off, so on a
// device requiring its JS would throw: here it fails the spec instead.
jest.mock("expo-camera", () => {
  throw new Error("expo-camera was required with TV QR sign-in off");
});
jest.mock("expo-location", () => {
  throw new Error("expo-location was required with home Wi-Fi switching off");
});

jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => ({ push: jest.fn() }),
}));
jest.mock("@/providers/JellyfinProvider", () => {
  const { atom } = jest.requireActual("jotai");
  return {
    apiAtom: atom(null),
    userAtom: atom({ Id: "user-1", Name: "Ada" }),
    useJellyfin: () => ({ logout: jest.fn() }),
  };
});
// The other sections of the screens have nothing to do with the flags.
jest.mock("@/components/common/HeaderButton", () => ({
  HeaderButton: () => null,
}));
jest.mock("@/components/settings/AppLanguageSelector", () => ({
  AppLanguageSelector: () => null,
}));
jest.mock("@/components/settings/QuickConnect", () => ({
  QuickConnect: () => null,
}));
jest.mock("@/components/settings/StorageSettings", () => ({
  StorageSettings: () => null,
}));
jest.mock("@/components/settings/UserInfo", () => ({ UserInfo: () => null }));
jest.mock("@/components/settings/CustomHeadersSettings", () => ({
  CustomHeadersSettings: () => null,
}));
jest.mock("@/components/settings/LocalNetworkSettings", () => ({
  LocalNetworkSettings: () => {
    const { Text } = jest.requireActual("react-native");
    return <Text>local-network-settings</Text>;
  },
}));
jest.mock("@/hooks/useMyNotifications", () => ({
  useMyNotifications: () => ({ supported: false, mine: undefined }),
}));
jest.mock("@/providers/SyncPlayProvider", () => ({
  useSyncPlay: () => ({ available: false }),
}));

describe("features Adafin turns off", () => {
  test("both are off in this build", () => {
    const { ADAFIN_FEATURES } = jest.requireActual("@/adafin/features");

    expect(ADAFIN_FEATURES).toEqual({
      tvQrSignIn: false,
      homeWifiSwitching: false,
    });
  });

  test("Settings offers no TV sign-in by QR code, and still offers About", async () => {
    const Settings = require("@/app/(auth)/(tabs)/(more)/settings").default;
    await render(<Settings />);

    expect(screen.queryByText("pairing.pair_with_phone")).toBeNull();
    expect(screen.getByText("adafin.about.title")).toBeTruthy();
  });

  test("the TV sign-in screen loads without expo-camera", () => {
    expect(() =>
      require("@/components/companion/CompanionLoginScreen"),
    ).not.toThrow();
  });

  test("Network settings show no home Wi-Fi section", async () => {
    const Network =
      require("@/app/(auth)/(tabs)/(more)/settings/network/page").default;
    await render(<Network />);

    expect(screen.queryByText("local-network-settings")).toBeNull();
  });

  test("the Wi-Fi provider never asks for location and reports it unavailable", async () => {
    const {
      WifiSsidProvider,
      useWifiSsid,
    } = require("@/providers/WifiSsidProvider");
    const Probe = () => {
      const { permissionStatus, isLoading } = useWifiSsid();
      return <Text>{`${permissionStatus} ${isLoading}`}</Text>;
    };

    await render(
      <WifiSsidProvider>
        <Probe />
      </WifiSsidProvider>,
    );

    expect(screen.getByText("unavailable false")).toBeTruthy();
  });
});
