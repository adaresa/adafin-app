// Spec for app/(auth)/tv-subtitle-modal.tsx and the hook that opens it. It
// lives here rather than next to the page because Expo Router turns every file
// under app/ into a route.
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react-native";
import { Provider } from "jotai";
import TVSubtitleModal from "@/app/(auth)/tv-subtitle-modal";
import type { Track } from "@/features/player/controls/types";
import { useTVSubtitleModal } from "@/hooks/useTVSubtitleModal";
import { type TVSubtitleModalState } from "@/utils/atoms/tvSubtitleModal";
import { store } from "@/utils/store";

/** What reached the router and the caller, in order. */
const mockCalls: string[] = [];
const mockRouter = {
  back: jest.fn(() => {
    mockCalls.push("back");
  }),
  push: jest.fn(),
};
jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => mockRouter,
}));
/** The sheet's back and menu handler, as it last handed it over. */
let mockBackPress: () => boolean | null | undefined = () => false;
jest.mock("@/hooks/useTVBackPress", () => ({
  useTVBackPress: (handler: () => boolean | null | undefined) => {
    mockBackPress = handler;
  },
}));
/** How many times one press fires onPress, to stand for a remote that fires twice. */
let mockSelectFires = 1;
// The rows are React Native Pressables inside the panel, so the double
// is the Pressable itself: one press calls onPress mockSelectFires times.
jest.mock("react-native/Libraries/Components/Pressable/Pressable", () => {
  const { createElement, forwardRef } = jest.requireActual("react");
  const Pressable = jest.requireActual(
    "react-native/Libraries/Components/Pressable/Pressable",
  ).default;
  return {
    __esModule: true,
    default: forwardRef(
      (props: { onPress?: (event: unknown) => void }, ref: unknown) =>
        createElement(Pressable, {
          ...props,
          ref,
          onPress:
            props.onPress &&
            ((event: unknown) => {
              for (let fire = 0; fire < mockSelectFires; fire++)
                props.onPress?.(event);
            }),
        }),
    ),
  };
});
// The real scale and settings read the settings atom, which loads the whole
// settings UI.
jest.mock("@/constants/TVTypography", () => ({
  useScaledTVTypography: () => ({ callout: 20, body: 18, title: 28 }),
}));
const mockUpdateSettings = jest.fn();
jest.mock("@/utils/atoms/settings", () => ({
  useSettings: () => ({
    settings: {
      subtitleSize: 1,
      defaultSubtitleLanguage: { ThreeLetterISOLanguageName: "fre" },
    },
    updateSettings: mockUpdateSettings,
  }),
}));
jest.mock("@/components/tv", () => ({
  TVSettingsStepper: jest.requireActual(
    "@/components/tv/settings/TVSettingsStepper",
  ).TVSettingsStepper,
}));
jest.mock("@/components/tv/hooks/useTVFocusAnimation", () => ({
  useTVFocusAnimation: () => ({
    focused: false,
    handleFocus: () => {},
    handleBlur: () => {},
    animatedStyle: {},
  }),
}));

type Downloaded = { type: "local"; path: string } | { type: "server" };
const mockDownload = jest.fn<Promise<Downloaded>, [{ id: string }]>();
const mockSearch = jest.fn();
jest.mock("@/hooks/useRemoteSubtitles", () => ({
  useRemoteSubtitles: () => ({
    hasOpenSubtitlesApiKey: true,
    isSearching: false,
    searchError: null,
    searchResults: [
      {
        id: "result-1",
        name: "Movie.FR.srt",
        providerName: "OpenSubtitles",
        format: "srt",
        language: "fre",
      },
    ],
    search: mockSearch,
    downloadAsync: (result: { id: string }) => mockDownload(result),
  }),
}));

const open = async (state: NonNullable<TVSubtitleModalState>) => {
  const { result } = await renderHook(() => useTVSubtitleModal());
  await act(async () => result.current.showSubtitleModal(state));
  // The app reads its atoms from this store, through the provider at its root.
  await render(
    <Provider store={store}>
      <TVSubtitleModal />
    </Provider>,
  );
};

const newTrack = {
  name: "French",
  index: 4,
  setTrack: () => {
    mockCalls.push("show French");
  },
};
const refreshTracks = jest.fn<Promise<Track[]>, []>();
const openSearch = () =>
  open({
    kind: "search",
    item: { Id: "movie-1", Name: "Movie" } as BaseItemDto,
    knownTracks: [-1, 3],
    refreshTracks,
    addFile: (path) => {
      mockCalls.push(`added ${path}`);
    },
  });

const pick = (name = "Movie.FR.srt") =>
  act(async () => {
    await fireEvent.press(screen.getByText(name));
  });
const wait = (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockCalls.length = 0;
  mockSelectFires = 1;
  mockDownload.mockResolvedValue({ type: "server" });
  refreshTracks.mockResolvedValue([
    { name: "English", index: 3, setTrack: () => {} },
    newTrack,
  ]);
});
afterEach(() => jest.useRealTimers());

test("searches in the person's own subtitle language", async () => {
  await openSearch();
  expect(mockSearch).toHaveBeenCalledWith({ language: "fre" });
  expect(screen.getByText("French")).toBeTruthy();
});

test("looks again in another language, and Back only leaves the languages", async () => {
  await openSearch();
  await pick("player.language");
  expect(screen.queryByText("Movie.FR.srt")).toBeNull();
  await act(async () => {
    mockBackPress();
  });
  expect(mockCalls).toEqual([]);
  expect(screen.getByText("Movie.FR.srt")).toBeTruthy();

  await pick("player.language");
  await pick("German");
  expect(mockSearch).toHaveBeenLastCalledWith({ language: "ger" });
});

// Showing it can replace the player's route, which the panel's own route would
// swallow: the panel closes first.
test("closes, then shows the subtitle the server took in", async () => {
  await openSearch();
  await pick();
  expect(mockCalls).toEqual([]);
  await wait(5000);
  expect(mockCalls).toEqual(["back", "show French"]);
});

test("closes, then shows a subtitle saved on the TV", async () => {
  mockDownload.mockResolvedValue({ type: "local", path: "/movie.fr.srt" });
  await openSearch();
  await pick();
  expect(mockCalls).toEqual(["back", "added /movie.fr.srt"]);
});

// One remote select on Android TV can fire onPress twice in the same JS batch
// (react-native-tvos#110/#138, see useAppRouter).
test("downloads once when one select fires twice", async () => {
  mockSelectFires = 2;
  await openSearch();
  await pick();
  expect(mockDownload).toHaveBeenCalledTimes(1);
});

test("says so when the new subtitle never shows up", async () => {
  refreshTracks.mockResolvedValue([]);
  await openSearch();
  await pick();
  await wait(10_000);
  expect(screen.getByText("player.subtitle_apply_failed")).toBeTruthy();
  expect(screen.getByText("Movie.FR.srt")).toBeTruthy();
  expect(mockCalls).toEqual([]);
});

test("changes nothing when the panel was closed during the download", async () => {
  await openSearch();
  await pick();
  await act(async () => {
    mockBackPress();
    mockBackPress();
  });
  await wait(10_000);
  expect(mockCalls).toEqual(["back"]);
});

test("changes the size and the timing as the keys are pressed", async () => {
  const onDelayChange = jest.fn();
  await open({ kind: "style", delay: 0.25, onDelayChange });
  await fireEvent.press(
    screen.getByLabelText("home.settings.subtitles.subtitle_size, 1.0x, +"),
  );
  expect(mockUpdateSettings).toHaveBeenCalledWith({ subtitleSize: 1.1 });
  await fireEvent.press(
    screen.getByLabelText("player.subtitle_sync, +0.25 s, +"),
  );
  expect(onDelayChange).toHaveBeenCalledWith(0.5);
  expect(screen.getByText("+0.5 s")).toBeTruthy();
});
