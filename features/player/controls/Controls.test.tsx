import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { createStore, Provider } from "jotai";
import { type ReactNode, useState } from "react";
import { AccessibilityInfo, BackHandler } from "react-native";
import { SLEEP_TIMER_MINUTES } from "@/constants/Playback";
import type { PlayerGroup } from "@/features/player/direct/useDirectPlayerSyncPlay";
import { lastTap } from "@/test-utils/gestureHandler";
import { JotaiQueryWrapper, QueryWrapper } from "@/test-utils/queryWrapper";
import { makeSharedValue } from "@/test-utils/reanimated";
import { settingsAtom } from "@/utils/atoms/settings";
import { defaultValues } from "@/utils/atoms/settingsSchema";
import { sleepTimerAtom } from "@/utils/atoms/sleepTimer";
import { CONTROLS_CONSTANTS } from "./constants";
import * as videoTime from "./hooks/useVideoTime";

jest.mock(
  "expo-key-event",
  () => jest.requireActual("@/test-utils/playerControlsNative").keyEventModule,
);
jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);
jest.mock(
  "react-native-gesture-handler",
  () => jest.requireActual("@/test-utils/gestureHandler").gestureHandlerModule,
);
jest.mock("./contexts/VideoContext", () => ({
  useVideoContext: () => ({
    subtitleTracks: [
      { name: "Disable", index: -1, setTrack: jest.fn() },
      { name: "English", index: 2, setTrack: jest.fn() },
    ],
    audioTracks: [{ name: "Swedish", index: 1, setTrack: jest.fn() }],
  }),
}));
jest.mock("./contexts/PlayerContext", () => ({
  usePlayerContext: () => ({
    playerRef: { current: null },
    item: { Id: "episode-5" },
    mediaSource: null,
    isVideoLoaded: true,
    tracksReady: true,
    downloadedItem: null,
  }),
}));
jest.mock("./EpisodeList", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    EpisodeList: ({ goToItem }: { goToItem: (item: object) => void }) => (
      <Text onPress={() => goToItem({ Id: "episode-9", Type: "Episode" })}>
        episode 9
      </Text>
    ),
  };
});
let mockNext: object | null = null;
let mockPrevious: object | null = null;
jest.mock("@/hooks/usePlaybackManager", () => ({
  usePlaybackManager: () => ({
    nextItem: mockNext,
    previousItem: mockPrevious,
  }),
}));
const mockRouter = {
  setParams: jest.fn(),
  back: jest.fn(),
  replace: jest.fn(),
};
jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => mockRouter,
}));
jest.mock("@/hooks/useServerVersion", () => ({
  useServerVersion: () => "12.0.0",
}));
jest.mock("@/hooks/useOrientation", () => ({
  useOrientation: () => ({ orientation: 1, lockOrientation: jest.fn() }),
}));
jest.mock("@/providers/OfflineModeProvider", () => ({
  useOfflineMode: () => false,
}));
jest.mock(
  "@/providers/DownloadProvider",
  () => jest.requireActual("@/test-utils/appProviders").downloadModule,
);
jest.mock(
  "@/providers/NetworkStatusProvider",
  () => jest.requireActual("@/test-utils/appProviders").networkStatusModule,
);
jest.mock("@/providers/JellyfinProvider", () => {
  const { atom } = jest.requireActual("jotai");
  return { apiAtom: atom(null), userAtom: atom(null) };
});

jest.mock("./panels/GroupPanel", () => {
  const { Text } = jest.requireActual("react-native");
  return { GroupPanel: () => <Text>the queue</Text> };
});

// After the mocks: an import runs before the doubles above are ready.
const { Controls } = require("./Controls") as typeof import("./Controls");

const minutes = (count: number) => count * 600_000_000;
const episode = {
  Id: "episode-5",
  Name: "The Undertow",
  Type: "Episode" as const,
  SeriesName: "Deep Water",
  ParentIndexNumber: 1,
  IndexNumber: 5,
  RunTimeTicks: minutes(40),
  Chapters: [
    { Name: "Opening", StartPositionTicks: 0 },
    { Name: "The harbor", StartPositionTicks: minutes(10) },
  ],
};
const film = {
  Id: "film-1",
  Name: "Low Tide",
  Type: "Movie" as const,
  RunTimeTicks: minutes(90),
};

const on = {
  play: jest.fn(),
  pause: jest.fn(),
  seek: jest.fn(),
  togglePlay: jest.fn(),
  setPlaybackSpeed: jest.fn(),
  onZoomToggle: jest.fn(),
  onToggleTechnicalInfo: jest.fn(),
  setShowControls: jest.fn(),
};

const Player = ({
  item = episode,
  isPlaying = true,
  group = null,
}: {
  item?: object;
  isPlaying?: boolean;
  group?: PlayerGroup | null;
}) => {
  const [showControls, setShowControls] = useState(true);
  const [locked, setLocked] = useState(false);
  const [values] = useState(() => ({
    progress: makeSharedValue(0),
    cacheProgress: makeSharedValue(0),
    isSeeking: makeSharedValue(false),
  }));
  return (
    <Controls
      {...(values as any)}
      {...on}
      item={item}
      isPlaying={isPlaying}
      isBuffering={false}
      group={group}
      showControls={showControls}
      locked={locked}
      setLocked={setLocked}
      setShowControls={(shown, options) => {
        on.setShowControls(shown, options);
        setShowControls(shown);
      }}
    />
  );
};

const open = (props: Parameters<typeof Player>[0] = {}) =>
  render(<Player {...props} />, { wrapper: JotaiQueryWrapper });

const press = (label: string) =>
  act(async () => {
    fireEvent.press(screen.getByLabelText(label));
  });

let mockBackHandler: Parameters<typeof BackHandler.addEventListener>[1];
const pressBack = () =>
  mockBackHandler({} as Parameters<typeof mockBackHandler>[0]);

beforeEach(() => {
  mockNext = null;
  mockPrevious = null;
  jest
    .spyOn(AccessibilityInfo, "isScreenReaderEnabled")
    .mockResolvedValue(false);
  jest
    .spyOn(BackHandler, "addEventListener")
    .mockImplementation((_event, handler) => {
      mockBackHandler = handler;
      return { remove: () => {} };
    });
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test("an episode offers its episodes, tracks, the next one and the rest", async () => {
  mockNext = { Id: "episode-6", Type: "Episode", Name: "Slack" };
  await open();
  expect(screen.getByText("The Undertow")).toBeTruthy();
  expect(screen.getByLabelText("player.episodes")).toBeTruthy();
  expect(screen.getByLabelText("player.audio_and_subtitles")).toBeTruthy();
  expect(screen.getByLabelText("player.more")).toBeTruthy();

  await press("player.next_episode");
  expect(mockRouter.setParams).toHaveBeenCalledWith(
    expect.objectContaining({ itemId: "episode-6" }),
  );
});

test("a film offers only what it has", async () => {
  await open({ item: film });
  expect(screen.queryByLabelText("player.episodes")).toBeNull();
  expect(screen.queryByLabelText("player.next_episode")).toBeNull();
  expect(screen.queryByLabelText("chapters.open")).toBeNull();
  expect(screen.getByLabelText("player.audio_and_subtitles")).toBeTruthy();
});

test("the panels hold the tracks, the speed, the picture and the quality", async () => {
  await open();
  await press("player.audio_and_subtitles");
  expect(screen.getByRole("radio", { name: "Swedish" })).toBeTruthy();
  expect(screen.getByRole("radio", { name: "English" })).toBeTruthy();
  expect(screen.getByLabelText("player.menu.subtitle_size")).toBeTruthy();
  await act(async () => void pressBack());

  await press("player.more");
  await press("1.5x");
  expect(on.setPlaybackSpeed).toHaveBeenCalledWith(1.5, expect.anything());
  await press("player.zoom_to_fill");
  expect(on.onZoomToggle).toHaveBeenCalled();
  await press("player.menu.quality");
  expect(screen.getAllByRole("radio").length).toBeGreaterThan(3);
});

test("the one before is a row only when the episode list lacks it", async () => {
  const ofShow = { ...episode, SeriesId: "deep-water" };
  mockPrevious = { ...ofShow, Id: "episode-4", Name: "Ebb" };
  const { unmount } = await open({ item: ofShow });
  await press("player.more");
  expect(screen.queryByLabelText("player.previous_item")).toBeNull();
  await unmount();

  // A queue can have a clip before an episode, which its episodes don't list.
  mockPrevious = { Id: "clip-1", Type: "Video", Name: "Harbor" };
  await open({ item: ofShow });
  await press("player.more");
  await press("player.previous_item");
  expect(mockRouter.setParams).toHaveBeenCalledWith(
    expect.objectContaining({ itemId: "clip-1" }),
  );
});

test("technical info is under More only once it is switched on in Settings", async () => {
  const { unmount } = await open();
  await press("player.more");
  expect(screen.queryByLabelText("player.menu.technical_info")).toBeNull();
  await unmount();

  const store = createStore();
  store.set(settingsAtom, { ...defaultValues, showTechnicalDetails: true });
  await render(<Player />, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <Provider store={store}>
        <QueryWrapper>{children}</QueryWrapper>
      </Provider>
    ),
  });
  await press("player.more");
  await press("player.menu.technical_info");
  expect(on.onToggleTechnicalInfo).toHaveBeenCalled();
});

// It left the player: the episode list was no screen of its own.
test("Android's back button closes a panel, not the player", async () => {
  await open();
  await press("player.more");
  let handled: boolean | null | undefined;
  await act(async () => {
    handled = pressBack();
  });
  expect(handled).toBe(true);
  expect(screen.queryByText("player.menu.speed")).toBeNull();
  expect(mockRouter.back).not.toHaveBeenCalled();
});

test("looking through the episodes holds the video, and closing lets it go on", async () => {
  await open();
  await press("player.episodes");
  expect(on.pause).toHaveBeenCalledTimes(1);
  await act(async () => void pressBack());
  expect(on.play).toHaveBeenCalledTimes(1);
});

test("a paused video stays paused when the episodes close", async () => {
  await open({ isPlaying: false });
  await press("player.episodes");
  await act(async () => void pressBack());
  expect(on.play).not.toHaveBeenCalled();
});

test("an episode picked from the list plays in place", async () => {
  await open();
  await press("player.episodes");
  await act(async () => {
    fireEvent.press(screen.getByText("episode 9"));
  });
  expect(mockRouter.setParams).toHaveBeenCalledWith(
    expect.objectContaining({ itemId: "episode-9" }),
  );
  expect(screen.queryByText("episode 9")).toBeNull();
});

test("a chapter picked from the list seeks there", async () => {
  await open();
  await press("chapters.open");
  await act(async () => {
    fireEvent.press(screen.getByRole("radio", { name: "The harbor" }));
  });
  expect(on.seek).toHaveBeenCalledWith(600_000);
});

test("the controls go away by themselves while playing, without a haptic", async () => {
  jest.useFakeTimers();
  await open();
  await act(async () => {
    jest.advanceTimersByTime(CONTROLS_CONSTANTS.TIMEOUT);
  });
  expect(on.setShowControls).toHaveBeenCalledWith(false, { quiet: true });
});

test("they stay while paused", async () => {
  jest.useFakeTimers();
  await open({ isPlaying: false });
  await act(async () => {
    jest.advanceTimersByTime(CONTROLS_CONSTANTS.TIMEOUT * 3);
  });
  expect(on.setShowControls).not.toHaveBeenCalled();
});

test("they stay while a panel is open", async () => {
  jest.useFakeTimers();
  await open();
  await press("player.more");
  await act(async () => {
    jest.advanceTimersByTime(CONTROLS_CONSTANTS.TIMEOUT * 3);
  });
  expect(on.setShowControls).not.toHaveBeenCalled();
});

test("a screen reader moves through the video in steps", async () => {
  await open();
  const scrubber = screen.getByLabelText("player.position");
  await act(async () => {
    fireEvent(scrubber, "accessibilityAction", {
      nativeEvent: { actionName: "increment" },
    });
  });
  expect(on.seek).toHaveBeenCalledWith(10_000);
});

test("no end time before the player knows where it is", async () => {
  const time = jest
    .spyOn(videoTime, "useVideoTime")
    .mockReturnValue({ currentTime: 0, remainingTime: 0 });
  await open();
  expect(screen.queryByText(/ends_at/)).toBeNull();
  time.mockRestore();
});

test("no next episode before the player knows where it is", async () => {
  mockNext = { Id: "episode-6", Name: "Slack Water", Type: "Episode" };
  const time = jest
    .spyOn(videoTime, "useVideoTime")
    .mockReturnValue({ currentTime: 0, remainingTime: 0 });
  await open();
  expect(screen.queryByLabelText("player.keep_watching")).toBeNull();
  time.mockRestore();
});

test("the next episode can be turned down, and stays down", async () => {
  mockNext = { Id: "episode-6", Name: "Slack Water", Type: "Episode" };
  const time = jest
    .spyOn(videoTime, "useVideoTime")
    .mockReturnValue({ currentTime: 100_000, remainingTime: 5_000 });
  const { rerender } = await open();
  expect(screen.getByLabelText("player.keep_watching")).toBeTruthy();
  await press("player.keep_watching");
  expect(screen.queryByLabelText("player.keep_watching")).toBeNull();

  time.mockReturnValue({ currentTime: 105_000, remainingTime: 0 });
  await rerender(<Player isPlaying={false} />);
  expect(screen.queryByLabelText("player.keep_watching")).toBeNull();
  expect(mockRouter.setParams).not.toHaveBeenCalled();
  expect(mockRouter.replace).not.toHaveBeenCalled();
  time.mockRestore();
});

test("a tap on the scrubber seeks there, without a movement of the finger", async () => {
  await open({ item: film });
  await act(async () => {
    fireEvent(screen.getByLabelText("player.position"), "layout", {
      nativeEvent: { layout: { width: 300, height: 44 } },
    });
  });
  await act(async () => lastTap.end?.({ x: 100 }, true));
  expect(on.seek).toHaveBeenCalledWith(30 * 60_000);
});

const openWithStore = async () => {
  const store = createStore();
  store.set(settingsAtom, defaultValues);
  await render(<Player />, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <Provider store={store}>
        <QueryWrapper>{children}</QueryWrapper>
      </Provider>
    ),
  });
  return store;
};

test("a sleep timer is set under More, and says how long is left", async () => {
  const store = await openWithStore();
  await press("player.more");
  await press("player.sleep_timer");
  const now = Date.now();
  await act(async () => {
    fireEvent.press(screen.getAllByLabelText("player.sleep_timer_minutes")[0]);
  });
  expect(store.get(sleepTimerAtom)?.minutes).toBe(SLEEP_TIMER_MINUTES[0]);
  expect(store.get(sleepTimerAtom)?.endsAt).toBeGreaterThanOrEqual(
    now + SLEEP_TIMER_MINUTES[0] * 60_000,
  );
  // Back on More.
  expect(screen.getByText("player.sleep_timer_left")).toBeTruthy();

  await press("player.sleep_timer");
  await press("player.sleep_timer_none");
  expect(store.get(sleepTimerAtom)).toBeNull();
});

test("locked, a touch or Android's back does nothing but show the way out", async () => {
  await open();
  await press("player.more");
  await press("player.lock_controls");
  expect(screen.queryByText("player.menu.speed")).toBeNull();
  expect(screen.queryByLabelText("player.close_player")).toBeNull();

  let handled: boolean | null | undefined;
  await act(async () => {
    handled = pressBack();
  });
  expect(handled).toBe(true);

  await press("player.unlock");
  expect(screen.queryByLabelText("player.unlock")).toBeNull();
  expect(screen.getByLabelText("player.close_player")).toBeTruthy();
});

test("in a group, what is picked plays for everybody, and the queue is under More", async () => {
  const group = {
    status: "Movie night · Paused",
    hasNext: true,
    next: jest.fn(),
    previous: jest.fn(),
    openHere: jest.fn(),
    playItem: jest.fn(),
  };
  await open({ group });
  expect(screen.getByText("Movie night · Paused")).toBeTruthy();
  // The next one is the queue's, also with nothing after this in its own show.
  await press("player.next_item");
  expect(group.next).toHaveBeenCalledTimes(1);

  await press("player.episodes");
  await act(async () => {
    fireEvent.press(screen.getByText("episode 9"));
  });
  expect(group.playItem).toHaveBeenCalledWith(
    expect.objectContaining({ Id: "episode-9" }),
  );
  expect(mockRouter.setParams).not.toHaveBeenCalled();

  await press("player.more");
  expect(screen.queryByLabelText("player.sleep_timer")).toBeNull();
  await press("syncplay.title");
  expect(screen.getByText("the queue")).toBeTruthy();
});

test("on Android the sound can be moved too", async () => {
  const { Platform } = require("react-native");
  const os = Platform.OS;
  Platform.OS = "android";
  try {
    await open();
    await press("player.audio_and_subtitles");
    await press("player.audio_later");
    expect(screen.getByLabelText("player.audio_sync")).toBeTruthy();
  } finally {
    Platform.OS = os;
  }
});
