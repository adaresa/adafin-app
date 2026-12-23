import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { createStore, Provider } from "jotai";
import { type ReactNode, useState } from "react";
import { JotaiQueryWrapper, QueryWrapper } from "@/test-utils/queryWrapper";
import { makeSharedValue } from "@/test-utils/reanimated";
import { settingsAtom } from "@/utils/atoms/settings";
import { defaultValues } from "@/utils/atoms/settingsSchema";
import type { TVOptionModalState } from "@/utils/atoms/tvOptionModal";
import * as videoTime from "./hooks/useVideoTime";

jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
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
const mockSetSubtitlePosition = jest.fn();
const mockPlayerRef = {
  current: { setSubtitlePosition: mockSetSubtitlePosition },
};
jest.mock("./contexts/PlayerContext", () => ({
  usePlayerContext: () => ({
    playerRef: mockPlayerRef,
    item: { Id: "episode-5" },
    mediaSource: null,
    isVideoLoaded: true,
    tracksReady: true,
    downloadedItem: null,
  }),
}));
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn() };
jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => mockRouter,
}));
jest.mock("@/providers/OfflineModeProvider", () => ({
  useOfflineMode: () => false,
}));
jest.mock(
  "@/providers/DownloadProvider",
  () => jest.requireActual("@/test-utils/appProviders").downloadModule,
);
jest.mock("@/providers/InactivityProvider", () => ({
  useInactivity: () => ({ resetInactivityTimer: () => {} }),
}));
let mockUser: object | null = null;
jest.mock("@/providers/JellyfinProvider", () => {
  const { atom } = jest.requireActual("jotai");
  return { apiAtom: atom(null), userAtom: atom(() => mockUser) };
});
/** The remote, as the player listens to it. */
const mockRemote = new Set<(event: { eventType: string }) => void>();
jest.mock("@/hooks/useTVEventHandler", () => ({
  useTVEventHandler: (handler: (event: { eventType: string }) => void) => {
    const { useEffect } = jest.requireActual("react");
    useEffect(() => {
      mockRemote.add(handler);
      return () => void mockRemote.delete(handler);
    });
  },
}));
let mockMenu: TVOptionModalState = null;
jest.mock("@/hooks/useTVOptionModal", () => ({
  useTVOptionModal: () => ({
    showOptions: (menu: TVOptionModalState) => {
      mockMenu = menu;
    },
  }),
}));

// After the mocks: an import runs before the doubles above are ready.
const { Controls } = require("./Controls.tv") as typeof import("./Controls.tv");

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
const next = { Id: "episode-6", Type: "Episode" as const, Name: "Slack" };

const on = {
  play: jest.fn(),
  pause: jest.fn(),
  seek: jest.fn(),
  togglePlay: jest.fn(),
  setPlaybackSpeed: jest.fn(),
  onZoomToggle: jest.fn(),
  onToggleTechnicalInfo: jest.fn(),
  onBitrateChange: jest.fn(),
  onSubtitleIndexChange: jest.fn(),
  onAudioIndexChange: jest.fn(),
  goToItem: jest.fn(),
};

const Player = ({
  isPlaying = true,
  shown = true,
  item = episode,
  nextItem = next,
}: {
  isPlaying?: boolean;
  shown?: boolean;
  item?: object;
  nextItem?: object | null;
}) => {
  const [showControls, setShowControls] = useState(shown);
  const [values] = useState(() => ({
    progress: makeSharedValue(60_000),
    cacheProgress: makeSharedValue(0),
    isSeeking: makeSharedValue(false),
  }));
  return (
    <Controls
      {...(values as any)}
      {...on}
      item={item}
      nextItem={nextItem}
      isPlaying={isPlaying}
      playbackSpeed={1}
      isZoomedToFill={false}
      showControls={showControls}
      setShowControls={setShowControls}
    />
  );
};

const open = (props: Parameters<typeof Player>[0] = {}) =>
  render(<Player {...props} />, { wrapper: JotaiQueryWrapper });
const press = (label: string) =>
  act(async () => {
    fireEvent.press(screen.getByLabelText(label));
  });
const remote = (eventType: string) =>
  act(async () => {
    for (const handler of [...mockRemote]) handler({ eventType });
  });
const row = (label: string) =>
  mockMenu?.options.find((option) => option.label === label);
const at = (remainingTime: number) =>
  jest
    .spyOn(videoTime, "useVideoTime")
    .mockReturnValue({ currentTime: 100_000, remainingTime });

beforeEach(() => {
  mockMenu = null;
  mockUser = null;
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test("four named actions, and everything else under More", async () => {
  await open();
  for (const label of [
    "player.episodes",
    "player.audio_and_subtitles",
    "player.next_episode",
    "player.more",
  ]) {
    expect(screen.getByLabelText(label)).toBeTruthy();
  }
  await press("player.more");
  expect(row("player.menu.quality")?.page?.options.length).toBeGreaterThan(3);
  expect(row("player.menu.speed")?.detail).toBe("1x");

  await act(async () => row("chapters.title")?.page?.onSelect(600_000));
  expect(on.seek).toHaveBeenLastCalledWith(600_000);
  row("player.zoom_to_fill")?.value();
  expect(on.onZoomToggle).toHaveBeenCalled();
  // The episode list holds the one before, and few ever read the numbers.
  expect(row("player.previous_item")).toBeUndefined();
  expect(row("player.menu.technical_info")).toBeUndefined();
});

test("mute is there only to undo it", async () => {
  const { unmount } = await open();
  await press("player.more");
  expect(row("player.mute")).toBeUndefined();
  await unmount();

  const onToggleMute = jest.fn();
  Object.assign(on, { isMuted: true, onToggleMute });
  await open();
  await press("player.more");
  row("player.mute")?.value();
  expect(onToggleMute).toHaveBeenCalled();
  Object.assign(on, { isMuted: false });
});

test("technical info is under More once it is switched on in Settings", async () => {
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
  row("player.menu.technical_info")?.value();
  expect(on.onToggleTechnicalInfo).toHaveBeenCalled();
});

test("audio and subtitles are one panel, with what is chosen marked", async () => {
  await open();
  await press("player.audio_and_subtitles");
  expect(row("player.subtitles_off")?.selected).toBe(true);
  row("English")?.value();
  expect(on.onSubtitleIndexChange).toHaveBeenCalledWith(2);
});

test.each([
  [false, 0],
  [true, 1],
])(
  "subtitle search is offered to an account that may: %s",
  async (allowed, offered) => {
    mockUser = { Policy: { EnableSubtitleManagement: allowed } };
    await open();
    await press("player.audio_and_subtitles");
    expect(row("player.subtitle_style")).toBeDefined();
    expect(
      mockMenu?.options.filter(
        ({ label }) => label === "player.search_subtitles",
      ),
    ).toHaveLength(offered);
  },
);

test("up or down brings the controls, and left and right seek without them", async () => {
  await open({ shown: false });
  const reachable = () =>
    screen.getByLabelText("player.more").props.focusable !== false;
  expect(reachable()).toBe(false);
  await remote("right");
  await waitFor(() => expect(on.seek).toHaveBeenLastCalledWith(10_000));
  expect(reachable()).toBe(false);
  await remote("down");
  expect(reachable()).toBe(true);
});

test("lifts the subtitles over the bar of a seek with the controls away", async () => {
  jest.useFakeTimers();
  await open({ shown: false });
  await act(async () => {
    fireEvent(screen.getByTestId("player-bottom"), "layout", {
      nativeEvent: { layout: { height: 400 } },
    });
  });
  const position = () => mockSetSubtitlePosition.mock.calls.at(-1)?.[0];
  await act(async () => jest.advanceTimersByTime(1000));
  expect(position()).toBe(100);
  await remote("right");
  expect(position()).toBe(70);
});

test("the controls go away while playing and stay while paused", async () => {
  jest.useFakeTimers();
  const playing = await open();
  await act(async () => jest.advanceTimersByTime(6000));
  expect(screen.getByLabelText("player.more").props.focusable).toBe(false);
  await playing.unmount();

  await open({ isPlaying: false });
  await act(async () => jest.advanceTimersByTime(20_000));
  expect(screen.getByLabelText("player.more").props.focusable).not.toBe(false);
});

// It started 10 s before the end and played the next one after 8 of them.
test("the next episode waits for the end of this one", async () => {
  const time = at(8000);
  const view = await open({ shown: false });
  expect(screen.getByText("Slack")).toBeTruthy();
  expect(on.goToItem).not.toHaveBeenCalled();

  time.mockReturnValue({ currentTime: 108_000, remainingTime: 0 });
  await view.rerender(<Player shown={false} />);
  expect(on.goToItem).toHaveBeenCalledWith(next);
});

test("the next episode can be turned down", async () => {
  const time = at(8000);
  const view = await open({ shown: false });
  await press("player.keep_watching");
  expect(screen.queryByText("Slack")).toBeNull();
  time.mockReturnValue({ currentTime: 108_000, remainingTime: 0 });
  await view.rerender(<Player shown={false} isPlaying={false} />);
  expect(on.goToItem).not.toHaveBeenCalled();
});
