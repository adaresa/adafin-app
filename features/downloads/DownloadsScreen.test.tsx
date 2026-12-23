import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { Alert } from "react-native";
import { DownloadsScreen } from "./DownloadsScreen";
import type { DownloadsHub } from "./hub";
import type { StoredTitle } from "./model";
import { setHubSettings } from "./settings";

let mockHub: Partial<DownloadsHub>;
const mockPush = jest.fn();
const mockShowSheet = jest.fn();

// The real module needs the native worklets runtime.
jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("@/test-utils/reanimated").reanimatedModule,
  __esModule: true,
}));
jest.mock("./hub", () => ({ useDownloadsHub: () => mockHub }));
jest.mock("./useDownloadRates", () => ({
  useDownloadRates: () => ({ rates: new Map(), total: undefined }),
}));
jest.mock("./settings", () => ({ setHubSettings: jest.fn() }));
jest.mock("expo-router", () => ({ useIsFocused: () => true }));
jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => ({ push: mockPush }),
}));
jest.mock("@/providers/AudioStorage/covers", () => ({
  keptCoverUri: () => undefined,
}));
jest.mock("@/providers/MusicPlayerProvider", () => ({
  useMusicPlayer: () => ({ currentTrack: null }),
}));
jest.mock("@/features/shell/TabBarTop", () => ({ useTabBarTop: () => 82 }));
jest.mock(
  "@/hooks/useNetworkStatus",
  () => jest.requireActual("@/test-utils/appProviders").networkStatusModule,
);
jest.mock("@/hooks/useAppActive", () => ({ useAppActive: () => true }));
jest.mock("@/hooks/useActionSheet", () => ({
  useActionSheet: () => ({ showActionSheetWithOptions: mockShowSheet }),
}));
jest.mock("@/utils/atoms/api", () => ({
  apiAtom: jest.requireActual("jotai").atom(null),
}));
jest.mock("@/features/manhwa/downloads/downloads", () => ({
  savedCoverUri: () => undefined,
}));
jest.mock("@/features/manhwa/session/state", () => {
  const { atom } = jest.requireActual("jotai");
  return { manhwaSessionAtom: atom(null), manhwaTabVisibleAtom: atom(false) };
});
jest.mock("@/features/shell/TabRootHeader", () => ({
  StatusBackdrop: () => null,
  TabRootHeader: ({ actions }: { actions: React.ReactNode }) => actions,
  useTabRootScroll: () => ({ scrollY: { value: 0 }, onScroll: undefined }),
}));

const hub = (titles: StoredTitle[]): Partial<DownloadsHub> => ({
  jobs: [],
  titles,
  storage: { video: 0, chapters: 0, free: 1_000_000, fraction: 0 } as never,
  settings: { allowCellular: false, paused: false, smart: false },
});

const FILM = {
  key: "video:film",
  engine: "video",
  kind: "movie",
  titleId: "film",
  title: "Film",
  count: 1,
  bytes: 1_000,
  finishedIds: [],
} as unknown as StoredTitle;

const ALBUM = {
  key: "music:lights",
  engine: "song",
  kind: "music",
  titleId: "lights",
  title: "Northern Lights",
  units: 9,
  bytes: 1_000,
  finishedIds: [],
  item: { Id: "aurora", AlbumId: "lights" },
} as unknown as StoredTitle;

const EMPTY = "adafin.hub.empty_title";
const MUSIC = "music.title";
const READY = "adafin.hub.ready_offline";
const MOBILE_DATA = "adafin.hub.cellular";

describe("the Downloads page", () => {
  beforeEach(() => jest.clearAllMocks());

  test("says only that nothing is there until something is downloaded", async () => {
    mockHub = hub([]);
    await render(<DownloadsScreen />);

    expect(screen.getByText(EMPTY)).toBeTruthy();
    expect(screen.queryByText(READY)).toBeNull();
    expect(screen.queryByText(MOBILE_DATA)).toBeNull();
  });

  test("an empty page leads on to something to download", async () => {
    mockHub = hub([]);
    await render(<DownloadsScreen />);
    await fireEvent.press(screen.getByText("adafin.hub.empty_action"));
    expect(mockPush).toHaveBeenCalledWith("/(auth)/(tabs)/(libraries)");
  });

  test("shows storage and the downloads once there is one", async () => {
    mockHub = hub([FILM]);
    await render(<DownloadsScreen />);

    expect(screen.queryByText(EMPTY)).toBeNull();
    expect(screen.getByText(READY)).toBeTruthy();
  });

  test("More goes straight to the settings while they are all it holds", async () => {
    mockHub = hub([FILM]);
    await render(<DownloadsScreen />);
    await fireEvent.press(screen.getByLabelText("adafin.hub.more"));
    expect(mockPush).toHaveBeenCalledWith("/download-settings");
    expect(mockShowSheet).not.toHaveBeenCalled();
  });

  test("More is a menu once a download has been watched", async () => {
    mockHub = hub([{ ...FILM, finishedIds: ["film"] }]);
    await render(<DownloadsScreen />);
    await fireEvent.press(screen.getByLabelText("adafin.hub.more"));
    expect(mockShowSheet).toHaveBeenCalledTimes(1);
  });

  test("shows downloaded music alone, and opens it from the phone", async () => {
    mockHub = hub([ALBUM]);
    await render(<DownloadsScreen />);

    expect(screen.queryByText(EMPTY)).toBeNull();
    expect(screen.getByText(READY)).toBeTruthy();
    expect(screen.queryByText(MUSIC)).toBeNull();
    await fireEvent.press(screen.getByText("Northern Lights"));
    expect(mockPush).toHaveBeenCalledWith(
      expect.objectContaining({ params: { titleId: "lights" } }),
    );
  });

  // From an older version, or gone from the server: they still take space.
  test("offers to remove downloaded songs nobody can name", async () => {
    mockHub = hub([
      { ...ALBUM, key: "music:", titleId: "", title: "", item: undefined },
    ]);
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    alert.mockClear();
    await render(<DownloadsScreen />);

    await fireEvent.press(screen.getByText("adafin.hub.unnamed_songs"));

    expect(mockPush).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith(
      "adafin.hub.remove_one_confirm",
      "adafin.hub.unnamed_songs_hint",
      expect.anything(),
    );
  });

  test("picks music and films together to remove", async () => {
    const remove = jest.fn(async () => {});
    mockHub = { ...hub([FILM, ALBUM]), remove };
    const alert = jest
      .spyOn(Alert, "alert")
      .mockImplementation((_title, _message, buttons) =>
        buttons?.[1].onPress?.(),
      );
    await render(<DownloadsScreen />);

    // One Edit, over both the films and the music.
    expect(screen.getByText(MUSIC)).toBeTruthy();
    await fireEvent.press(screen.getByText("adafin.hub.edit"));
    // Over the tab bar by the window's inset, not the page's own.
    expect(screen.getByTestId("remove-bar")).toHaveStyle({ bottom: 90 });
    const remover = () =>
      screen.getByRole("button", {
        name: /adafin.downloads.remove|adafin.hub.remove_selected/,
      });
    expect(remover()).toBeDisabled();
    await fireEvent.press(screen.getByText("Northern Lights"));
    await fireEvent.press(screen.getAllByText("Film")[0]);
    expect(remover()).toBeEnabled();
    expect(mockPush).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText(/adafin.hub.remove_selected/));

    expect(alert).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(remove).toHaveBeenCalledTimes(2));
  });

  // The words used to say the state, "Wi-Fi only" beside a switch that is off.
  test.each([true, false])(
    "names the mobile data switch the same when it is %s",
    async (allowCellular) => {
      mockHub = {
        ...hub([FILM]),
        settings: { allowCellular, paused: false, smart: false },
      };
      await render(<DownloadsScreen />);

      expect(screen.getByText(MOBILE_DATA)).toBeTruthy();
      const control = screen.getByRole("switch");
      expect(control.props.value).toBe(allowCellular);
      await fireEvent(control, "valueChange", !allowCellular);
      expect(setHubSettings).toHaveBeenCalledWith({
        allowCellular: !allowCellular,
      });
    },
  );
});
