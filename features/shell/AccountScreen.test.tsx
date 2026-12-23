import { fireEvent, render, screen } from "@testing-library/react-native";
import { getDefaultStore } from "jotai";
import { Alert } from "react-native";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { serverLine } from "@/utils/serverUrl/serverLine";
import { AccountScreen, accountTopPadding } from "./AccountScreen";

const mockPush = jest.fn();
const mockNavigate = jest.fn();
const mockBack = jest.fn();
const mockLogout = jest.fn();
let mockSettings: Record<string, unknown> = {};
let mockSeerrApi: unknown;
let mockManhwaRequestsBase: string | undefined;
let mockUpdateReady = false;
const mockRestart = jest.fn();

jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);
jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => ({
    push: mockPush,
    navigate: mockNavigate,
    back: mockBack,
  }),
}));
jest.mock("@/providers/JellyfinProvider", () => ({
  useJellyfin: () => ({ logout: mockLogout }),
}));
jest.mock("@/utils/atoms/settings", () => ({
  useSettings: () => ({ settings: mockSettings }),
}));
jest.mock("@/features/seerr/useSeerr", () => ({
  useSeerr: () => ({ seerrApi: mockSeerrApi }),
}));
jest.mock("@/features/manhwa/requests/queries", () => ({
  useManhwaRequests: () => ({ offered: Boolean(mockManhwaRequestsBase) }),
}));
jest.mock("@/utils/secureCredentials", () => ({
  getPreviousServers: () => [
    { address: "https://media.example.com", name: "Home server" },
  ],
}));
jest.mock("@/features/updates/useUpdateChecks", () => ({
  useUpdateReady: () => mockUpdateReady,
}));
jest.mock("@/features/updates/otaUpdates", () => ({
  restartIntoUpdate: () => mockRestart(),
}));
// The links have their own spec, utils/customLinks.test.tsx.
jest.mock("@/components/more/CustomLinksGroup", () => {
  const { Text } = jest.requireActual("react-native");
  return { CustomLinksGroup: () => <Text>custom links</Text> };
});

const store = getDefaultStore();

beforeEach(() => {
  jest.clearAllMocks();
  mockSettings = {};
  mockSeerrApi = undefined;
  mockManhwaRequestsBase = undefined;
  mockUpdateReady = false;
  store.set(apiAtom, { basePath: "https://media.example.com" } as never);
  store.set(userAtom, { Id: "user-1", Name: "Mira" } as never);
});

describe("The account sheet", () => {
  test("says who is signed in to which server", async () => {
    await render(<AccountScreen />);

    expect(screen.getByText("Mira")).toBeTruthy();
    expect(screen.getByText("Home server · media.example.com")).toBeTruthy();
  });

  test("opens switching account and Settings in this stack", async () => {
    await render(<AccountScreen />);

    for (const [label, href] of [
      ["adafin.shell.switch_account", "/switch-account"],
      ["tabs.settings", "/settings"],
    ]) {
      await fireEvent.press(screen.getByLabelText(label));
      expect(mockPush).toHaveBeenLastCalledWith(href);
    }
  });

  // Each is one tap further, in Settings.
  test("leaves what Settings has to Settings, an administrator's sessions too", async () => {
    store.set(userAtom, {
      Id: "admin",
      Name: "Mira",
      Policy: { IsAdministrator: true },
    } as never);
    await render(<AccountScreen />);

    expect(screen.queryByText("adafin.shell.download_settings")).toBeNull();
    expect(screen.queryByText("home.sessions.title")).toBeNull();
    expect(screen.queryByText("adafin.about.title")).toBeNull();
  });

  // Favorites and Watchlists are video: they open in Watch, with Watch's root
  // under them so the tab has a way back.
  test("opens Favorites and Watchlists in the Watch tab", async () => {
    mockSettings = { streamyStatsServerUrl: "https://stats.example.com" };
    await render(<AccountScreen />);

    await fireEvent.press(
      screen.getByLabelText("tabs.favorites, adafin.shell.in_watch"),
    );
    expect(mockNavigate).toHaveBeenLastCalledWith(
      "/(auth)/(tabs)/(libraries)/favorites",
      { withAnchor: true },
    );
    await fireEvent.press(
      screen.getByLabelText("watchlists.title, adafin.shell.in_watch"),
    );
    expect(mockNavigate).toHaveBeenLastCalledWith(
      "/(auth)/(tabs)/(libraries)/watchlists",
      { withAnchor: true },
    );
  });

  // Your requests live in Search (M13), with Seerr signed in or the
  // server's manhwa requests offered.
  test("opens Your requests in the Search tab when Seerr is there", async () => {
    await render(<AccountScreen />);
    expect(screen.queryByText("adafin.search.your_requests")).toBeNull();

    mockSeerrApi = {};
    await render(<AccountScreen />);
    await fireEvent.press(
      screen.getByLabelText(
        "adafin.search.your_requests, adafin.shell.in_search",
      ),
    );
    expect(mockNavigate).toHaveBeenLastCalledWith(
      "/(auth)/(tabs)/(search)/requests",
      { withAnchor: true },
    );
  });

  test("offers Your requests with the server's manhwa requests alone", async () => {
    mockManhwaRequestsBase = "https://media.example.com/manhwa-requests/v1";
    await render(<AccountScreen />);
    expect(
      screen.getByLabelText(
        "adafin.search.your_requests, adafin.shell.in_search",
      ),
    ).toBeTruthy();
  });

  test("keeps More's conditions: Watchlists, links", async () => {
    await render(<AccountScreen />);

    expect(screen.queryByText("watchlists.title")).toBeNull();
    expect(screen.queryByText("custom links")).toBeNull();
    expect(screen.queryByText("home.sessions.title")).toBeNull();
  });

  test("shows the server's links when they are turned on", async () => {
    mockSettings = { showCustomMenuLinks: true };
    await render(<AccountScreen />);

    expect(screen.getByText("custom links")).toBeTruthy();
  });

  test("logs out only once it is confirmed", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await render(<AccountScreen />);

    await fireEvent.press(
      screen.getByLabelText("home.settings.log_out_button"),
    );
    expect(mockLogout).not.toHaveBeenCalled();

    const buttons = alert.mock.calls[0][2] ?? [];
    buttons.find((button) => button.style === "destructive")?.onPress?.();
    expect(mockLogout).toHaveBeenCalledTimes(1);
  });

  test("offers a restart only once an update has downloaded", async () => {
    const { rerender } = await render(<AccountScreen />);
    expect(screen.queryByLabelText(/adafin.shell.update_ready/)).toBeNull();

    mockUpdateReady = true;
    await rerender(<AccountScreen />);
    await fireEvent.press(
      screen.getByLabelText(
        "adafin.shell.update_ready, adafin.shell.update_restart",
      ),
    );
    expect(mockRestart).toHaveBeenCalledTimes(1);
  });

  test("closes", async () => {
    await render(<AccountScreen />);

    await fireEvent.press(screen.getByTestId("account-close"));
    expect(mockBack).toHaveBeenCalled();
  });
});

describe("serverLine", () => {
  test("names the server, then its host", () => {
    expect(serverLine("https://media.example.com:8920", "Home")).toBe(
      "Home · media.example.com:8920",
    );
  });

  test("shows only the host when the name adds nothing", () => {
    expect(serverLine("https://media.example.com")).toBe("media.example.com");
    expect(serverLine("https://media.example.com", "media.example.com")).toBe(
      "media.example.com",
    );
  });
});

describe("accountTopPadding", () => {
  test("adds no status bar inset on iOS, where the page sheet starts below it", () => {
    expect(accountTopPadding("ios", 59)).toBe(16);
  });

  test("clears the status bar on Android, where the modal is full screen", () => {
    expect(accountTopPadding("android", 24)).toBe(32);
  });
});
