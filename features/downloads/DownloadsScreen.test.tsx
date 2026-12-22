import { fireEvent, render, screen } from "@testing-library/react-native";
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

const EMPTY = "adafin.hub.empty_title";
const READY = "adafin.hub.ready_offline";
const MOBILE_DATA = "adafin.hub.cellular";

describe("the Downloads page", () => {
  test("says only that nothing is there until something is downloaded", async () => {
    mockHub = hub([]);
    await render(<DownloadsScreen />);

    expect(screen.getByText(EMPTY)).toBeTruthy();
    expect(screen.queryByText(READY)).toBeNull();
    expect(screen.queryByText(MOBILE_DATA)).toBeNull();
  });

  test("shows storage and the downloads once there is one", async () => {
    mockHub = hub([FILM]);
    await render(<DownloadsScreen />);

    expect(screen.queryByText(EMPTY)).toBeNull();
    expect(screen.getByText(READY)).toBeTruthy();
  });

  test("More goes straight to the settings while they are all it holds", async () => {
    mockHub = hub([]);
    await render(<DownloadsScreen />);
    await fireEvent.press(screen.getByLabelText("adafin.hub.more"));
    expect(mockPush).toHaveBeenCalledWith("/download-settings");
    expect(mockShowSheet).not.toHaveBeenCalled();
  });

  test("More is a menu once there are downloads to remove", async () => {
    mockHub = hub([FILM]);
    await render(<DownloadsScreen />);
    await fireEvent.press(screen.getByLabelText("adafin.hub.more"));
    expect(mockShowSheet).toHaveBeenCalledTimes(1);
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
