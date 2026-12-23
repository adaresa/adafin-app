import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { Provider } from "jotai";
import { QueryWrapper } from "@/test-utils/queryWrapper";
import { tvUserSwitchModalAtom } from "@/utils/atoms/tvUserSwitchModal";
import type { SavedServer } from "@/utils/secureCredentials";
import { store } from "@/utils/store";

/**
 * Covers `app/(auth)/(account)/settings.tv.tsx`, the TV settings tab root.
 * Expo Router would turn a spec under `app/` into a route.
 */

jest.mock("@/components/tv", () => ({
  TVBelowTabBar: ({ children }: { children: React.ReactNode }) => children,
  TVSectionHeader: () => null,
  // The rows render for real: a mock that returns null hides the native prop
  // `hasTVPreferredFocus` lands on, which is the whole point of the spec below.
  TVSettingsOptionButton: jest.requireActual(
    "@/components/tv/settings/TVSettingsOptionButton",
  ).TVSettingsOptionButton,
  TVSettingsRow: jest.requireActual("@/components/tv/settings/TVSettingsRow")
    .TVSettingsRow,
  TVSettingsToggle: jest.requireActual(
    "@/components/tv/settings/TVSettingsToggle",
  ).TVSettingsToggle,
}));
/** Saved servers the screen reads; the current one lists other accounts. */
let mockServers: SavedServer[] = [];
let mockFocused = true;
const mockRequestTVFocus = jest.fn();
const mockShowOptions = jest.fn();
const mockUpdateSettings = jest.fn();
const mockLogout = jest.fn();
const mockSavedLogin = jest.fn();
const mockPasswordLogin = jest.fn();

jest.mock("expo-router", () => ({ useIsFocused: () => mockFocused }));
jest.mock("@/utils/requestTVFocus", () => ({
  requestTVFocus: (view: unknown) => mockRequestTVFocus(view),
}));
jest.mock(
  "react-native-mmkv",
  () => jest.requireActual("@/test-utils/mmkv").mmkvModule,
);
// The settings only read its table of bitrates. The component pulls in the
// bottom sheet, which needs the native worklets.
jest.mock("@/components/BitrateSelector", () => ({
  BITRATES: [{ key: "Max", value: undefined }],
}));
jest.mock("@/utils/atoms/settings", () => {
  const settings = jest
    .requireActual("@/test-utils/settings")
    .makeSettingsModule();
  return {
    ...jest.requireActual("@/utils/atoms/settings"),
    ...settings,
    useSettings: () => ({
      ...settings.useSettings(),
      updateSettings: mockUpdateSettings,
    }),
  };
});
jest.mock(
  "@/utils/atoms/api",
  () => jest.requireActual("@/test-utils/jellyfinProvider").apiAtomsModule,
);
jest.mock("@/providers/JellyfinProvider", () => {
  const { atom } = jest.requireActual("jotai");
  return {
    ...jest.requireActual("@/test-utils/jellyfinProvider")
      .jellyfinProviderModule,
    cacheVersionAtom: atom(0),
    useJellyfin: () => ({
      loginWithSavedCredential: mockSavedLogin,
      loginWithPassword: mockPasswordLogin,
      logout: mockLogout,
    }),
  };
});
jest.mock("@/providers/SyncPlayProvider", () => ({
  useSyncPlay: () => ({ available: true }),
}));
jest.mock("@/providers/AudioStorage", () => ({ clearCache: jest.fn() }));
jest.mock("@/hooks/useMediaPreferences", () => ({
  useMediaPreferences: () => ({ cultures: [] }),
}));
jest.mock("@/hooks/useTVOptionModal", () => ({
  useTVOptionModal: () => ({ showOptions: mockShowOptions }),
}));
jest.mock(
  "@/hooks/useAppRouter",
  () => jest.requireActual("@/test-utils/stubModules").appRouterModule,
);
jest.mock("@/i18n", () => ({ APP_LANGUAGES: [] }));
jest.mock("@/utils/secureCredentials", () => ({
  getPreviousServers: () => mockServers,
}));
jest.mock("@/utils/topshelf/cache", () => ({
  clearTopShelfCacheSafely: jest.fn(),
}));
// The Auto quality rows format their labels with the language.
jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
}));

const SettingsTV = jest.requireActual(
  "@/app/(auth)/(account)/settings.tv",
).default;

/** The test api's server, with the signed-in user and a second, PIN protected account. */
const serverWithTwoAccounts = (): SavedServer => ({
  address: "https://jellyfin.example.com",
  accounts: [
    { userId: "user-1", username: "me", securityType: "none", savedAt: 1 },
    { userId: "user-2", username: "kid", securityType: "pin", savedAt: 2 },
  ],
});

const preferredFocusNodes = (container: {
  queryAll: (
    predicate: (node: {
      type: unknown;
      props: Record<string, unknown>;
    }) => boolean,
  ) => unknown[];
}) =>
  container.queryAll(
    (node) =>
      typeof node.type === "string" && node.props.hasTVPreferredFocus === true,
  );

/** Every string a rendered element holds, its label and its children's included. */
const textsOf = (node: unknown): string[] => {
  if (typeof node === "string") return [node];
  if (Array.isArray(node)) return node.flatMap(textsOf);
  const props = (node as { props?: { children?: unknown; label?: unknown } })
    ?.props;
  return [props?.label, props?.children].filter(Boolean).flatMap(textsOf);
};

beforeEach(() => {
  mockServers = [];
  mockFocused = true;
  mockRequestTVFocus.mockReset();
});

describe("TV settings tab", () => {
  // Swiping across the tvOS tab bar landed on the first settings row. The row
  // rendered with `isFirst` set hasTVPreferredFocus, and a tab root that sets
  // it pulls the focus off the bar as the tab first mounts.
  test("leaves the initial focus on the tab bar", async () => {
    const { container, getByText } = await render(<SettingsTV />, {
      wrapper: QueryWrapper,
    });

    getByText("home.settings.log_out_button");

    expect(preferredFocusNodes(container)).toHaveLength(0);
  });

  // Each of the first rows set it in its own configuration.
  test("leaves it there with another account", async () => {
    mockServers = [serverWithTwoAccounts()];
    const { container, getByText } = await render(<SettingsTV />, {
      wrapper: QueryWrapper,
    });

    getByText("home.settings.switch_user.switch_user");
    getByText("home.settings.log_out_button");

    expect(preferredFocusNodes(container)).toHaveLength(0);
  });

  // Buffers and drivers are pages of their own, not something to scroll past.
  test("shows the section the remote is on, and Advanced as a list of pages", async () => {
    const { getByLabelText, getByText, queryByText } = await render(
      <SettingsTV />,
      { wrapper: QueryWrapper },
    );
    getByText("home.settings.log_out_button");
    expect(queryByText("home.settings.advanced.home")).toBeNull();

    await fireEvent(getByLabelText("home.settings.advanced.title"), "focus");

    getByText("home.settings.advanced.home");
    getByText("home.settings.video_player.title");
    expect(queryByText("home.settings.log_out_button")).toBeNull();
  });

  test("answers for every kind of segment at once", async () => {
    const { getByLabelText, getByText } = await render(<SettingsTV />, {
      wrapper: QueryWrapper,
    });
    await fireEvent(
      getByLabelText("home.settings.playback_controls.title"),
      "focus",
    );
    await fireEvent.press(
      getByText("home.settings.other.segment_skip_settings"),
    );
    const { options, onSelect } = mockShowOptions.mock.lastCall[0];
    expect(options.map((o: { value: string }) => o.value)).toEqual([
      "auto",
      "ask",
      "none",
    ]);
    onSelect("auto");
    expect(mockUpdateSettings).toHaveBeenCalledWith({
      skipIntro: "auto",
      skipOutro: "auto",
      skipRecap: "auto",
      skipCommercial: "auto",
      skipPreview: "auto",
    });
  });

  test("logs out only once that is confirmed", async () => {
    const { getByText } = await render(<SettingsTV />, {
      wrapper: QueryWrapper,
    });
    await fireEvent.press(getByText("home.settings.log_out_button"));
    const { options, onSelect } = mockShowOptions.mock.lastCall[0];
    // The focus starts on the first one.
    expect(options[0].label).toBe("common.cancel");
    onSelect(options[0].value);
    expect(mockLogout).not.toHaveBeenCalled();
    onSelect(options[1].value);
    expect(mockLogout).toHaveBeenCalledTimes(1);
  });

  test("blocks Settings behind the picker and restores the Switch user row only after the pop", async () => {
    mockServers = [serverWithTwoAccounts()];
    const page = () => (
      <Provider store={store}>
        <SettingsTV />
      </Provider>
    );
    const { getByText, rerender, container } = await render(page(), {
      wrapper: QueryWrapper,
    });

    await fireEvent.press(getByText("home.settings.switch_user.switch_user"));
    const picker = store.get(tvUserSwitchModalAtom);
    expect(picker).not.toBeNull();
    expect(
      container.queryAll((node) => node.props.tvFocusable === false),
    ).toHaveLength(1);

    mockFocused = false;
    await act(async () => {
      picker?.onAccountSelect(mockServers[0].accounts[1]);
      store.set(tvUserSwitchModalAtom, null);
    });
    expect(mockSavedLogin).toHaveBeenCalledWith(
      mockServers[0].address,
      "user-2",
    );
    await act(
      () =>
        new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
    );
    expect(mockRequestTVFocus).not.toHaveBeenCalled();
    mockFocused = true;
    await rerender(page());
    await waitFor(() => expect(mockRequestTVFocus).toHaveBeenCalledTimes(1));
    // The row that opened the picker, not just any view.
    expect(
      textsOf(mockRequestTVFocus.mock.calls[0][0]?.props?.children),
    ).toContain("home.settings.switch_user.switch_user");
  });

  test("submits the password for the selected user on the current server", async () => {
    const server = serverWithTwoAccounts();
    server.accounts[1].securityType = "password";
    mockServers = [server];
    const { getByText } = await render(
      <Provider store={store}>
        <SettingsTV />
      </Provider>,
      {
        wrapper: QueryWrapper,
      },
    );
    await fireEvent.press(getByText("home.settings.switch_user.switch_user"));
    const picker = store.get(tvUserSwitchModalAtom);
    await act(async () => {
      await picker?.onPasswordSubmit("kid", "secret");
      store.set(tvUserSwitchModalAtom, null);
    });
    expect(mockPasswordLogin).toHaveBeenCalledWith(
      server.address,
      "kid",
      "secret",
    );
    expect(mockSavedLogin).not.toHaveBeenCalled();
  });
});
