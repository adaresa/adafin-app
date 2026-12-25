// Spec for app/(auth)/player/direct-player.tsx. It lives here rather than next
// to the page because Expo Router turns every file under app/ into a route.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react-native";
import i18next from "i18next";
import { getDefaultStore } from "jotai";
import { type ReactNode, useSyncExternalStore } from "react";
import DirectPlayerPage from "@/app/(auth)/player/direct-player";
import { playInOpenPlayer } from "@/features/player/openPlayer";
import { readLocalPlayback } from "@/features/remote/localPlayback";
import type { MpvPlayerViewProps } from "@/modules";
import type { makeApi } from "@/test-utils/jellyfinApi";
import { stubReactNative } from "@/test-utils/reactNative";
import {
  holdSharedValueWrites,
  releaseSharedValueWrites,
} from "@/test-utils/reanimated";
import { sleepTimerAtom } from "@/utils/atoms/sleepTimer";
import { subtitleTimingAtom } from "@/utils/atoms/subtitleTiming";

jest.mock("@/hooks/useNetworkStatus", () => ({
  useNetworkStatus: () => mockUseNetworkStatus(),
}));

let online = true;
const networkListeners = new Set<() => void>();
const setOnline = (value: boolean) => {
  online = value;
  for (const listener of networkListeners) listener();
};
const mockUseNetworkStatus = () => {
  const now = useSyncExternalStore(
    (listener) => {
      networkListeners.add(listener);
      return () => {
        networkListeners.delete(listener);
      };
    },
    () => online,
  );
  return { isConnected: now, serverConnected: now };
};

/** 19m 18s, the resume position of the item in the bug report. */
const RESUME_TICKS = 11_580_000_000;
/** 5m, the resume position of the episode after it. */
const NEXT_RESUME_TICKS = 3_000_000_000;
const RUNTIME_TICKS = 34_000_000_000;

const mockParams = {
  itemId: "item-1",
  audioIndex: "",
  subtitleIndex: "",
  mediaSourceId: "source-1",
  bitrateValue: "",
  offline: "false",
  playbackPosition: String(RESUME_TICKS),
};
type MockRemoval = (options: {
  data: { action: { type: string } };
  repeat: () => void;
}) => void;
// What the page last passed to usePreventRemove: whether it holds a removal,
// and what it does with one.
let mockPreventRemove: { held: boolean; onRemove?: MockRemoval } = {
  held: false,
};
const mockRepeat = jest.fn();
const mockRouter = {
  setParams: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: () => true,
};
/** False while a panel, a screen of its own, lies over the player. */
let mockInFront = true;
let mockNextItem: { Id: string; Type: string } | null = null;
let mockStreams: object[] = [];
const mockReportProgress = jest.fn(async (_info: unknown) => {});
const mockPlayer = {
  destroy: jest.fn(async () => {}),
  seekTo: jest.fn(),
  play: jest.fn(),
  pause: jest.fn(async () => {}),
  setSpeed: jest.fn(async () => {}),
  // The embedded subtitles of the file, as MPV lists them.
  getSubtitleTracks: jest.fn(async () => [
    { id: 1, lang: "eng", title: "English", codec: "subrip", external: false },
    { id: 2, lang: "fre", title: "French", codec: "subrip", external: false },
  ]),
  setSubtitleTrack: jest.fn(async (_id: number) => {}),
  disableSubtitles: jest.fn(async () => {}),
  setSubtitleDelay: jest.fn(async (_seconds: number) => {}),
  setAudioDelay: jest.fn(async (_seconds: number) => {}),
  applySyncPlayCommand: jest.fn(async (_command: object) => true),
  cancelSyncPlayCommands: jest.fn(async () => {}),
  stopPictureInPicture: jest.fn(async () => {}),
  updateInPictureInPicture: jest.fn(async (_props: object) => {}),
};
let mockPlayerProps: MpvPlayerViewProps | null = null;

// What the page the play came from holds: empty unless a test fills it.
let queryClient = new QueryClient();
beforeEach(() => {
  queryClient = new QueryClient();
});
const withQueryClient = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);
/** How many MPV views have mounted: each one loads its source from scratch. */
let mockPlayerMounts = 0;
/** What the page handed the controls: the shared position and its handlers. */
type ControlsProps = {
  locked?: boolean;
  setLocked?: (locked: boolean) => void;
  togglePlay: () => void;
  play: () => void;
  setPlaybackSpeed?: unknown;
  group?: {
    status?: string;
    next: () => void;
    playItem: (item: object) => void;
  } | null;
  progress: { get: () => number; set: (ms: number) => void };
  seek: (ms: number) => void;
  pause: () => void;
  onBitrateChange?: (bitrate: number | undefined) => void;
  onAudioIndexChange?: (index: number) => void;
  onRefreshSubtitleTracks?: () => Promise<unknown>;
  onSubtitleIndexChange?: (index: number) => void;
};
let mockControlsProps: ControlsProps | null = null;
/** What the page does when the seeking flag changes, to run by hand: the
 * reaction itself lives on the UI thread, which a spec does not have. */
let mockSeekReaction:
  | ((seeking: boolean, wasSeeking: boolean | null) => void)
  | null = null;
/** Set to have the server answer with a transcode instead of a direct stream. */
let mockTranscodingUrl: string | undefined;
/** Holds the next stream negotiation until `release` is called. */
const mockStreamHold: {
  held: boolean;
  release?: () => void;
  liveStreamId?: string;
} = { held: false };
/** The max streaming bitrate of each stream the page asked the server for. */
const mockAskedBitrates: (number | undefined)[] = [];
const mockSettings: {
  defaultBitrate?: { key: string; value?: number };
  defaultVideoOrientation?: number;
} = {};
const mockLockOrientation = jest.fn();
const mockRestoreOrientation = jest.fn();
const mockCoverUntilUpright = jest.fn();
let mockDownloads: Record<string, unknown> = {};
const mockNoop = () => {};
/** The commands the page handed the session socket. */
let mockSocketCommands: {
  volumeUp?: () => Promise<void>;
  volumeDown?: () => Promise<void>;
  stopPlayback?: () => void;
  seekPlayback?: (ticks: number) => void;
  nextTrack?: () => void;
  setSubtitleStreamIndex?: (index: number) => void;
  setAudioStreamIndex?: (index: number) => void;
} = {};
/** What the page did with the device volume: reads and writes, in order. */
const mockVolumeCalls: string[] = [];

/** The group, as the provider has it. */
const mockAsk = () => jest.fn(async (..._args: unknown[]) => {});
type GroupPlayer = import("@/features/syncplay/types").SyncPlayPlayerAdapter;
let mockGroupPlayer: GroupPlayer | null = null;
const mockSync = {
  enabled: false,
  connected: true,
  watching: true,
  error: null,
  group: null as { GroupId: string; GroupName?: string } | null,
  groupState: "Playing",
  currentPlaylistItemId: "entry-1",
  hasNext: true,
  hasPrevious: false,
  registerPlayer: (player: GroupPlayer) => {
    mockGroupPlayer = player;
    return () => {
      mockGroupPlayer = null;
    };
  },
  requestPause: mockAsk(),
  requestUnpause: mockAsk(),
  requestSeek: mockAsk(),
  requestNext: mockAsk(),
  requestPrevious: mockAsk(),
  stopWatching: mockAsk(),
  suspendGroup: mockAsk(),
  notifyBuffering: jest.fn(),
  notifyReady: jest.fn(),
  notifyProgress: jest.fn(),
};
jest.mock("@/providers/SyncPlayProvider", () => ({
  useSyncPlay: () => mockSync,
}));
jest.mock("@/providers/WebSocketProvider", () => ({
  useWebSocketContext: () => ({ retainInBackground: () => () => {} }),
}));
jest.mock("@/features/syncplay/availability", () => ({
  followsGroupsInJsPlayer: true,
}));
const mockPlayMedia = jest.fn();
jest.mock("@/hooks/usePlayMedia", () => ({
  usePlayMedia: () => mockPlayMedia,
}));

const mockNavigation = { setOptions: jest.fn() };
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockParams,
  useIsFocused: () => mockInFront,
  useNavigation: () => ({ getParent: () => mockNavigation }),
  usePreventRemove: (held: boolean, onRemove?: MockRemoval) => {
    mockPreventRemove = { held, onRemove };
    return () => {};
  },
}));
jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("@/test-utils/reanimated").reanimatedModule,
  useAnimatedReaction: (_prepare: unknown, react: typeof mockSeekReaction) => {
    mockSeekReaction = react;
  },
}));
jest.mock("@/utils/customHeaders", () =>
  jest.requireActual("@/test-utils/customHeaders").customHeadersModule(),
);
jest.mock("@/providers/JellyfinProvider", () => {
  const { atom } = jest.requireActual("jotai");
  const { makeApi: make } = jest.requireActual("@/test-utils/jellyfinApi");
  const mockApi = make();
  return { apiAtom: atom(mockApi), userAtom: atom({ Id: "user-1" }), mockApi };
});
jest.mock("@/providers/DownloadProvider", () => ({
  useDownload: () => ({
    getDownloadedItems: () => [],
    getDownloadedItemById: (id: string) => mockDownloads[id],
  }),
}));
jest.mock("@/providers/InactivityProvider", () => ({
  useInactivity: () => ({
    pauseInactivityTimer: mockNoop,
    resumeInactivityTimer: mockNoop,
  }),
}));
jest.mock("@/providers/OfflineModeProvider", () => ({
  OfflineModeProvider: ({ children }: { children: React.ReactNode }) =>
    children,
}));
jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => mockRouter,
}));
jest.mock("@/hooks/useHaptic", () => ({ useHaptic: () => mockNoop }));
jest.mock("@/hooks/useOrientation", () => ({
  useOrientation: () => ({
    lockOrientation: mockLockOrientation,
    restoreOrientation: mockRestoreOrientation,
    coverUntilUpright: mockCoverUntilUpright,
  }),
}));
jest.mock("@/hooks/usePlaybackManager", () => ({
  usePlaybackManager: () => ({
    reportPlaybackProgress: mockReportProgress,
    reportRemotePlaybackProgress: mockReportProgress,
    saveLocalPlaybackProgress: () => {},
    nextItem: mockNextItem,
    previousItem: null,
  }),
}));
jest.mock("@/hooks/usePlaybackSpeed", () => ({
  __esModule: true,
  default: () => ({ playbackSpeed: 1 }),
}));
jest.mock("@/hooks/useRevalidatePlaybackProgressCache", () => ({
  useInvalidatePlaybackProgressCache: () => mockNoop,
}));
jest.mock("@/hooks/useWebsockets", () => ({
  useWebSocket: (commands: typeof mockSocketCommands) => {
    mockSocketCommands = commands;
  },
}));
jest.mock("@/modules/system-volume", () => ({
  ...jest.requireActual("@/modules/system-volume"),
  getSystemVolume: () => {
    mockVolumeCalls.push("sync read");
    return 0.4;
  },
  getSystemVolumeAsync: async () => {
    mockVolumeCalls.push("async read");
    return 0.4;
  },
  setSystemVolume: (volume: number) => {
    mockVolumeCalls.push(`set ${volume.toFixed(2)}`);
  },
}));
// Where an alternate version starts is covered by
// getDefaultPlaySettings.test.ts; the version itself is not under test here.
jest.mock("@/hooks/useServerVersion", () => ({
  useServerVersion: () => "12.0.0",
}));
jest.mock("@/utils/atoms/settings", () => ({
  TVTypographyScale: {},
  getActivePlayerType: () => "mpv",
  useSettings: () => ({ settings: mockSettings, updateSettings: mockNoop }),
}));
jest.mock("@/utils/atoms/downloadedSubtitles", () => ({
  getSubtitlesForItem: () => [],
}));
jest.mock("@/utils/profiles/native", () => ({
  generateDeviceProfile: () => ({}),
}));
// A close retried after no answer waits before going out again; not here.
jest.mock("@/constants/Playback", () => ({
  ...jest.requireActual("@/constants/Playback"),
  LIVE_STREAM_CLOSE_RETRY_DELAY_MS: 0,
}));
jest.mock("@/utils/jellyfin/media/getStreamUrl", () => ({
  getStreamUrl: async ({
    item,
    maxStreamingBitrate,
  }: {
    item: { Id: string };
    maxStreamingBitrate?: number;
  }) => {
    mockAskedBitrates.push(maxStreamingBitrate);
    if (mockStreamHold.held) {
      await new Promise<void>((resolve) => (mockStreamHold.release = resolve));
    }
    return {
      mediaSource: {
        Id: "source-1",
        MediaStreams: mockStreams,
        DefaultAudioStreamIndex: 1,
        TranscodingUrl: mockTranscodingUrl,
        LiveStreamId: mockStreamHold.liveStreamId,
      },
      sessionId: `session-${item.Id}`,
      url: `https://jellyfin.example.com/Videos/${item.Id}/stream.mkv`,
    };
  },
}));
jest.mock("@/utils/jellyfin/bitrateTest", () => ({
  detectBitrate: async () => 12_000_000,
}));
jest.mock("@/features/player/subtitleStyle", () => ({
  applySubtitleStyle: async () => {},
  buildSubtitleStyle: () => ({}),
}));
jest.mock("@/components/Loader", () => ({ Loader: () => null }));
jest.mock("@/components/common/Text", () => ({ Text: () => null }));
const mockErrorProps: { message?: string; onRetry?: () => void } = {};
jest.mock("@/features/player/PlayerStates", () => ({
  PlayerBackdrop: () => null,
  PlayerLoading: () => null,
  PlayerError: (props: { message: string; onRetry: () => void }) => {
    Object.assign(mockErrorProps, props);
    return null;
  },
}));
jest.mock("@/features/player/controls/AutoSubtitleNotice", () => ({
  AutoSubtitleNotice: () => null,
}));
// The real controls seed the shared position with the item's resume point for
// the scrubber. That is display state: the reports must not depend on which
// controls happen to be mounted, so these render nothing and seed nothing. A
// test that needs the seed, or a handler the controls call, goes through the
// props they were given.
jest.mock("@/features/player/controls/Controls", () => ({
  Controls: (props: ControlsProps) => {
    mockControlsProps = props;
    return null;
  },
}));
jest.mock("@/features/player/controls/Controls.tv", () => ({
  Controls: (props: ControlsProps) => {
    mockControlsProps = props;
    return null;
  },
}));
jest.mock("@/features/player/controls/contexts/PlayerContext", () => ({
  PlayerProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/features/player/controls/contexts/VideoContext", () => ({
  VideoProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/features/player/controls/hooks", () => ({
  useAutoSubtitlesOnMute: () => ({ notice: null, clearNotice: mockNoop }),
  useMuteState: () => ({
    isMuted: false,
    toggleMute: mockNoop,
    reapplyPlayerMute: mockNoop,
  }),
}));
jest.mock("@/features/player/controls/utils/playback-speed-settings", () => ({
  updatePlaybackSpeedSettings: () => {},
}));
jest.mock("@/features/player/VideoPlayerView", () => {
  const React = jest.requireActual("react");
  const { View } = jest.requireActual("react-native");
  return {
    VideoPlayerView: React.forwardRef(
      (props: MpvPlayerViewProps, ref: React.Ref<unknown>) => {
        React.useImperativeHandle(ref, () => mockPlayer);
        React.useEffect(() => {
          mockPlayerMounts += 1;
        }, []);
        mockPlayerProps = props;
        return <View testID='mpv-view' />;
      },
    ),
  };
});

const api: ReturnType<typeof makeApi> = jest.requireMock(
  "@/providers/JellyfinProvider",
).mockApi;

const stopReports = () =>
  api.mock.history.post
    .filter((request) => request.url?.endsWith("/Sessions/Playing/Stopped"))
    .map((request) => JSON.parse(request.data));

/**
 * Each request that gives a live stream reference back: a close, and a stop
 * report that names the stream, which Jellyfin 12 and later close as well.
 */
const liveStreamReleases = () =>
  api.mock.history.post.flatMap((request) => {
    const url = request.url ?? "";
    const close = /\/LiveStreams\/Close\?liveStreamId=([^&]+)/.exec(url);
    if (close) return [close[1]];
    if (!url.endsWith("/Sessions/Playing/Stopped")) return [];
    const named = JSON.parse(request.data).LiveStreamId;
    return named ? [named] : [];
  });

const startReports = () =>
  api.mock.history.post.filter((request) =>
    request.url?.endsWith("/Sessions/Playing"),
  );

/** Opens the player and waits until MPV has been handed the stream. */
const openPlayer = async () => {
  await render(<DirectPlayerPage />, { wrapper: withQueryClient });
  await waitFor(() => expect(screen.getByTestId("mpv-view")).toBeTruthy());
  await waitFor(() => expect(startReports()).toHaveLength(1));
};

/** What the native view sends when MPV starts or resumes playing. */
const announcePlaying = async () => {
  await act(async () => {
    await mockPlayerProps?.onPlaybackStateChange?.({
      nativeEvent: { isPaused: false, isPlaying: true },
    } as Parameters<
      NonNullable<MpvPlayerViewProps["onPlaybackStateChange"]>
    >[0]);
  });
};

const announcePaused = async () => {
  await act(async () => {
    await mockPlayerProps?.onPlaybackStateChange?.({
      nativeEvent: { isPaused: true, isPlaying: false },
    } as Parameters<
      NonNullable<MpvPlayerViewProps["onPlaybackStateChange"]>
    >[0]);
  });
};

/** The position a handler asked the route to restart the player from. */
const restartPosition = () => {
  const [href] = mockRouter.replace.mock.calls[0];
  return new URLSearchParams(String(href).split("?")[1]).get(
    "playbackPosition",
  );
};

const progressEvent = (position: number, cacheSeconds = 0) =>
  ({
    nativeEvent: {
      position,
      duration: 3400,
      progress: position / 3400,
      cacheSeconds,
    },
  }) as Parameters<NonNullable<MpvPlayerViewProps["onProgress"]>>[0];

const tick = async (position: number, cacheSeconds?: number) => {
  await act(async () => {
    await mockPlayerProps?.onProgress?.(progressEvent(position, cacheSeconds));
  });
};

/**
 * The ticks MPV sent while the JS thread was held up, handled back to back
 * once it is free: none of them sees what the one before wrote to a shared
 * value, the UI thread has not taken it yet. `at` is the time they are handled.
 */
const pileUp = async (positions: number[], at = Date.now()) => {
  const clock = jest.spyOn(Date, "now").mockReturnValue(at);
  holdSharedValueWrites();
  try {
    await act(async () => {
      for (const position of positions) {
        void mockPlayerProps?.onProgress?.(progressEvent(position));
      }
    });
  } finally {
    releaseSharedValueWrites();
    clock.mockRestore();
  }
};

/**
 * Hardware back, the header button and a swipe all arrive as a removal, which
 * the page holds through usePreventRemove until it has stopped.
 */
const removePlayer = async () => {
  await act(async () => {
    if (mockPreventRemove.held) {
      mockPreventRemove.onRemove?.({
        data: { action: { type: "GO_BACK" } },
        repeat: mockRepeat,
      });
    }
  });
};

const leavePlayer = async () => {
  await removePlayer();
  await waitFor(() => expect(stopReports()).toHaveLength(1));
};

// The language the stream headers carry, the same for every test.
beforeAll(() => i18next.init({ lng: "sv", resources: {} }));

describe("direct player stop report", () => {
  beforeEach(() => {
    // The page logs each stream fetch it skips while the item is loading.
    jest.spyOn(console, "log").mockImplementation(() => {});
    mockPlayerProps = null;
    mockPlayerMounts = 0;
    mockControlsProps = null;
    mockSeekReaction = null;
    mockTranscodingUrl = undefined;
    mockStreamHold.liveStreamId = undefined;
    mockStreamHold.held = false;
    mockStreamHold.release = undefined;
    mockRouter.setParams.mockClear();
    mockRouter.replace.mockClear();
    mockReportProgress.mockClear();
    mockPlayer.destroy.mockClear();
    mockRepeat.mockClear();
    mockPreventRemove = { held: false };
    api.mock.reset();
    api.mock.onGet(/\/Items\/item-1/).reply(200, {
      Id: "item-1",
      Type: "Episode",
      RunTimeTicks: RUNTIME_TICKS,
      UserData: { PlaybackPositionTicks: RESUME_TICKS },
    });
    api.mock.onGet(/\/Items\/item-2/).reply(200, {
      Id: "item-2",
      Type: "Episode",
      RunTimeTicks: RUNTIME_TICKS,
      UserData: { PlaybackPositionTicks: NEXT_RESUME_TICKS },
    });
    api.mock.onPost(/\/Sessions\/Playing/).reply(204);
  });

  afterEach(async () => {
    // Unmounting sends the stop report for a player the test did not leave.
    // Wait for it here, or it lands in the next test's request history.
    const sessions = new Set(
      startReports().map((request) => JSON.parse(request.data).PlaySessionId),
    ).size;
    screen.unmount();
    await waitFor(() => expect(stopReports()).toHaveLength(sessions));
    jest.restoreAllMocks();
  });

  test("an error in the player offers to try again from the same place", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    await openPlayer();
    await announcePlaying();
    await tick(1300);
    await act(async () => {
      mockPlayerProps?.onError?.({
        nativeEvent: { error: "Failed to start renderer" },
      } as Parameters<NonNullable<MpvPlayerViewProps["onError"]>>[0]);
    });
    expect(mockErrorProps.message).toBe("player.error_message");

    await act(async () => mockErrorProps.onRetry?.());
    expect(mockRouter.replace).toHaveBeenCalledWith({
      pathname: "/player/direct-player",
      params: expect.objectContaining({
        itemId: "item-1",
        playbackPosition: "13000000000",
      }),
    });
  });

  // mpv takes a stream cut off by a lost connection for a finished one: it
  // pauses, and the frame stood still for good, also once back online.
  test("a stream cut off half way goes on from there once back online", async () => {
    await openPlayer();
    await announcePlaying();
    await tick(1300);
    await act(async () => setOnline(false));
    await announcePaused();
    expect(mockErrorProps.message).toBe("player.connection_lost_message");
    expect(mockRouter.replace).not.toHaveBeenCalled();

    await act(async () => setOnline(true));
    expect(mockRouter.replace).toHaveBeenCalledTimes(1);
    expect(mockRouter.replace).toHaveBeenCalledWith({
      pathname: "/player/direct-player",
      params: expect.objectContaining({
        itemId: "item-1",
        playbackPosition: "13000000000",
      }),
    });
  });

  // A file cut short stops at the same place for ever.
  test("a stream that stops at the same place again is not opened a third time", async () => {
    await openPlayer();
    await announcePlaying();
    await tick(1500);
    await announcePaused();
    expect(mockRouter.replace).toHaveBeenCalledTimes(1);
    await announcePlaying();
    await announcePaused();
    expect(mockRouter.replace).toHaveBeenCalledTimes(1);
    expect(mockErrorProps.message).toBe("player.error_message");
  });

  test.each([
    ["with video still in the buffer", 1700, 20],
    ["at the end", 3398, 0],
  ])("a pause %s is only a pause", async (_name, position, cacheSeconds) => {
    mockErrorProps.message = undefined;
    await openPlayer();
    await announcePlaying();
    await tick(position, cacheSeconds);
    await announcePaused();
    expect(mockErrorProps.message).toBeUndefined();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  test("a pause asked for is only a pause, whatever the buffer holds", async () => {
    mockErrorProps.message = undefined;
    await openPlayer();
    await announcePlaying();
    await tick(1900);
    await act(async () => mockControlsProps?.pause());
    await announcePaused();
    expect(mockErrorProps.message).toBeUndefined();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  // Position 0 would start the video over and overwrite its resume point.
  test("an item that never loaded is tried again as the route had it", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    const { playbackPosition } = mockParams;
    mockParams.playbackPosition = "";
    api.mock.onGet(/\/Items\/item-1/).reply(500);
    mockErrorProps.onRetry = undefined;
    await render(<DirectPlayerPage />, { wrapper: withQueryClient });
    await waitFor(() => expect(mockErrorProps.onRetry).toBeDefined());
    await act(async () => mockErrorProps.onRetry?.());
    mockParams.playbackPosition = playbackPosition;

    const [target] = mockRouter.replace.mock.calls[0];
    expect(target.params.itemId).toBe("item-1");
    expect(target.params.playbackPosition).toBe("");
  });

  // The item page's full copy of the item: the stream request goes out
  // without asking the server for the item again.
  test("plays from the item the page already fetched", async () => {
    queryClient.setQueryData(["item", "item-1", []], {
      Id: "item-1",
      Type: "Episode",
      RunTimeTicks: RUNTIME_TICKS,
      UserData: { PlaybackPositionTicks: RESUME_TICKS },
      MediaSources: [{ Id: "source-1" }],
    });

    await openPlayer();

    expect(
      api.mock.history.get.filter((request) =>
        /\/Items\/item-1/.test(request.url ?? ""),
      ),
    ).toHaveLength(0);
  });

  // Jellyfin clears the resume point of an item stopped below its minimum
  // resume percentage, so a stop at 0 for a session that never played would
  // wipe the progress.
  test("keeps the resume point when the player is left before MPV reports a position", async () => {
    await openPlayer();
    await leavePlayer();

    expect(stopReports()[0]).toMatchObject({
      ItemId: "item-1",
      PlaySessionId: "session-item-1",
      PositionTicks: RESUME_TICKS,
    });
  });

  // Expo Router 58 has no beforeRemove: the page holds the removal, stops, and
  // only then lets it through, so the old decoder is gone before the next
  // screen mounts.
  test("destroys the player before letting the removal through, and holds no later one", async () => {
    await openPlayer();
    await leavePlayer();

    expect(mockRepeat).toHaveBeenCalledTimes(1);
    expect(mockCoverUntilUpright.mock.invocationCallOrder[0]).toBeLessThan(
      mockRepeat.mock.invocationCallOrder[0],
    );
    expect(mockPlayer.destroy.mock.invocationCallOrder[0]).toBeLessThan(
      mockRepeat.mock.invocationCallOrder[0],
    );
    expect(mockPreventRemove.held).toBe(false);
  });

  // The view ticks as soon as the duration is known, and a tick at 0 can still
  // be the first thing an engine reports.
  test("keeps the resume point when the only tick so far is the one MPV sends before it has a position", async () => {
    await openPlayer();
    await tick(0);
    await leavePlayer();

    expect(stopReports()[0].PositionTicks).toBe(RESUME_TICKS);
  });

  // A progress report at 0 clears the resume point just like a stop at 0, and
  // the position written to the route is what the player restarts from.
  test("does not report that tick as progress or write it to the route", async () => {
    await openPlayer();
    await tick(0);

    expect(mockReportProgress).not.toHaveBeenCalled();
    expect(mockRouter.setParams).not.toHaveBeenCalledWith({
      playbackPosition: "0",
    });
  });

  // On Android the view announces playing as soon as it is created, long
  // before a frame, and that announcement is reported as progress.
  test("reports the start position when playing is announced before MPV has a position", async () => {
    await openPlayer();
    await announcePlaying();

    expect(mockReportProgress).toHaveBeenCalledTimes(1);
    expect(mockReportProgress).toHaveBeenCalledWith(
      expect.objectContaining({ PositionTicks: RESUME_TICKS }),
      expect.anything(),
    );
  });

  // The route's position is what a re-negotiated stream starts from.
  test("writes the start position to the route when the player is left before MPV has a position", async () => {
    await openPlayer();
    await leavePlayer();

    expect(mockRouter.setParams).toHaveBeenCalledWith({
      playbackPosition: String(RESUME_TICKS),
    });
  });

  // After a stream is re-negotiated mid-playback the controls seed the
  // scrubber with the item's stored resume point, which is older than the
  // position the new stream starts from.
  test("does not take what the controls seeded for the scrubber as the position", async () => {
    await openPlayer();
    mockControlsProps?.progress.set(60_000);
    await tick(0);
    await leavePlayer();

    expect(stopReports()[0].PositionTicks).toBe(RESUME_TICKS);
  });

  // The tick such a seek produces is at 0 too, and nothing follows it while
  // the player is paused.
  test("reports a seek to the start made before MPV has a position", async () => {
    await openPlayer();
    await act(async () => mockControlsProps?.seek(0));
    await tick(0);
    await leavePlayer();

    expect(stopReports()[0].PositionTicks).toBe(0);
  });

  test("reports where a seek made before MPV has a position went", async () => {
    await openPlayer();
    await act(async () => mockControlsProps?.seek(600_000));
    await leavePlayer();

    expect(stopReports()[0].PositionTicks).toBe(6_000_000_000);
  });

  test("reports a seek back to the start once playback has a position", async () => {
    await openPlayer();
    await tick(1200);
    await tick(0);
    await leavePlayer();

    expect(stopReports()[0].PositionTicks).toBe(0);
  });

  // A stream refetch takes the MPV view off screen and puts a new one back,
  // which loads from the route's position and ticks at 0 again. A downloaded
  // file and a remote path keep the same URL across that refetch.
  test("keeps the position when the stream is refetched and comes back with the same URL", async () => {
    await openPlayer();
    await tick(1200);

    mockParams.bitrateValue = "8000000";
    try {
      await screen.rerender(<DirectPlayerPage />);
      await waitFor(() => expect(mockPlayerMounts).toBe(2));
      await tick(0);
      await leavePlayer();

      // The route still says where this spec opened the player, and that is
      // where the new view starts.
      expect(stopReports()[0].PositionTicks).toBe(RESUME_TICKS);
    } finally {
      mockParams.bitrateValue = "";
    }
  });

  // Episode list, next episode: the page stays mounted and the route's item
  // changes under it.
  test("closes the outgoing episode at its position and starts the next one at its own", async () => {
    await openPlayer();
    await tick(1200);

    mockParams.itemId = "item-2";
    mockParams.playbackPosition = "";
    try {
      await screen.rerender(<DirectPlayerPage />);
      await waitFor(() => expect(mockPlayerMounts).toBe(2));
      await waitFor(() => expect(startReports()).toHaveLength(2));

      expect(stopReports()).toEqual([
        expect.objectContaining({
          ItemId: "item-1",
          PlaySessionId: "session-item-1",
          PositionTicks: 12_000_000_000,
        }),
      ]);

      await tick(0);
      await removePlayer();
      await waitFor(() => expect(stopReports()).toHaveLength(2));

      expect(stopReports()[1]).toMatchObject({
        ItemId: "item-2",
        PlaySessionId: "session-item-2",
        PositionTicks: NEXT_RESUME_TICKS,
      });
    } finally {
      mockParams.itemId = "item-1";
      mockParams.playbackPosition = String(RESUME_TICKS);
    }
  });

  // The app holds a phone upright, so "follow the phone" (0) has to be asked for.
  test("lets a video that follows the phone turn, and gives the app its orientation back", async () => {
    mockSettings.defaultVideoOrientation = 0;
    mockLockOrientation.mockClear();
    mockRestoreOrientation.mockClear();
    try {
      await openPlayer();
      expect(mockLockOrientation.mock.calls).toEqual([[0]]);
      expect(mockRestoreOrientation).not.toHaveBeenCalled();

      await screen.unmount();
      expect(mockRestoreOrientation).toHaveBeenCalledTimes(1);
    } finally {
      delete mockSettings.defaultVideoOrientation;
    }
  });

  // The media session, notification and foreground service are for this
  // screen: a view that only shows a clip (the subtitle preview) took the
  // audio focus and stopped the user's music.
  test("asks the player to keep playing with the screen off", async () => {
    await openPlayer();

    expect(mockPlayerProps?.backgroundPlayback).toBe(true);
  });

  test("tells the player an episode is not live", async () => {
    await openPlayer();

    expect(mockPlayerProps?.liveStream).toBe(false);
  });

  // A headset's Previous or fast forward on Live TV jumped to the start of the
  // stream or past its live edge.
  test("tells the player a TV channel is live", async () => {
    api.mock.onGet(/\/Items\/item-1/).reply(200, {
      Id: "item-1",
      Type: "TvChannel",
      UserData: {},
    });
    await openPlayer();

    expect(mockPlayerProps?.liveStream).toBe(true);
  });

  // The server shares a channel's stream between everyone watching it and
  // closes it when the last reference is given back. A stop report that named
  // the stream gave one back on top of the close, and another device on the
  // channel lost its picture.
  test("gives a TV channel's live stream back once when the player is left", async () => {
    api.mock.onGet(/\/Items\/item-1/).reply(200, {
      Id: "item-1",
      Type: "TvChannel",
      UserData: {},
    });
    mockStreamHold.liveStreamId = "live-1";
    await openPlayer();
    await leavePlayer();

    screen.unmount();
    await waitFor(() => expect(liveStreamReleases()).toContain("live-1"));

    expect(liveStreamReleases()).toEqual(["live-1"]);
  });

  // A remote Stop goes back only when there is a screen to go back to, and
  // the page stays up otherwise: the stream must still be given back, or the
  // channel's tuner stays held until the user leaves.
  test("gives a live stream back when a remote Stop leaves the page up", async () => {
    api.mock.onGet(/\/Items\/item-1/).reply(200, {
      Id: "item-1",
      Type: "TvChannel",
      UserData: {},
    });
    mockStreamHold.liveStreamId = "live-1";
    await openPlayer();

    await act(async () => mockSocketCommands.stopPlayback?.());
    await waitFor(() => expect(liveStreamReleases()).toEqual(["live-1"]));

    screen.unmount();
    await waitFor(() => expect(stopReports()).toHaveLength(1));
    await act(async () => {});
    expect(liveStreamReleases()).toEqual(["live-1"]);
  });

  // No answer: the close most likely never reached the server, and nothing
  // else gives the reference back, so the channel's tuner would stay held.
  test("tries a live stream's close again when it got no answer", async () => {
    api.mock.onGet(/\/Items\/item-1/).reply(200, {
      Id: "item-1",
      Type: "TvChannel",
      UserData: {},
    });
    api.mock.onPost(/\/LiveStreams\/Close/).networkErrorOnce();
    mockStreamHold.liveStreamId = "live-1";
    await openPlayer();
    await leavePlayer();

    screen.unmount();
    await waitFor(() => expect(liveStreamReleases()).toHaveLength(2));

    expect(liveStreamReleases()).toEqual(["live-1", "live-1"]);
  });

  test("a sleep timer that runs out stops the video and leaves, without a sound", async () => {
    const store = getDefaultStore();
    await openPlayer();
    await announcePlaying();
    mockRouter.back.mockClear();
    mockPlayer.pause.mockClear();
    store.set(sleepTimerAtom, { minutes: 15, endsAt: Date.now() + 60_000 });
    await tick(1200);
    expect(mockRouter.back).not.toHaveBeenCalled();

    store.set(sleepTimerAtom, { minutes: 15, endsAt: Date.now() - 1 });
    await tick(1201);
    expect(mockPlayer.pause).toHaveBeenCalledTimes(1);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(store.get(sleepTimerAtom)).toBeNull();
    await tick(1202);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  test("a sleep timer that ran out on a paused video does not stop it when it goes on", async () => {
    const store = getDefaultStore();
    await openPlayer();
    await announcePlaying();
    await announcePaused();
    mockRouter.back.mockClear();
    store.set(sleepTimerAtom, { minutes: 15, endsAt: Date.now() - 1 });
    await tick(1200);
    expect(mockRouter.back).not.toHaveBeenCalled();
    await announcePlaying();
    await tick(1201);
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(store.get(sleepTimerAtom)).toBeNull();
  });

  // The controls are new with each episode, and so is the engine's "playing".
  test("a lock and a sleep timer that runs out both hold over to the next episode", async () => {
    const store = getDefaultStore();
    await openPlayer();
    await announcePlaying();
    await tick(1200);
    expect(mockNavigation.setOptions).toHaveBeenLastCalledWith({
      gestureEnabled: true,
    });
    await act(async () => mockControlsProps?.setLocked?.(true));
    expect(mockNavigation.setOptions).toHaveBeenLastCalledWith({
      gestureEnabled: false,
    });
    mockRouter.back.mockClear();

    mockParams.itemId = "item-2";
    mockParams.playbackPosition = "";
    try {
      await screen.rerender(<DirectPlayerPage />);
      store.set(sleepTimerAtom, { minutes: 15, endsAt: Date.now() - 1 });
      await waitFor(() => expect(mockPlayerMounts).toBe(2));
      expect(mockControlsProps?.locked).toBe(true);
      await announcePaused();
      await announcePlaying();
      expect(mockRouter.back).not.toHaveBeenCalled();
      await tick(NEXT_RESUME_TICKS / 10_000_000 + 1);
      expect(mockRouter.back).toHaveBeenCalledTimes(1);
      expect(store.get(sleepTimerAtom)).toBeNull();
    } finally {
      store.set(sleepTimerAtom, null);
      mockParams.itemId = "item-1";
      mockParams.playbackPosition = String(RESUME_TICKS);
    }
  });

  test("the subtitles' timing goes to the engine, and 0 with another video", async () => {
    getDefaultStore().set(subtitleTimingAtom, { itemId: "item-1", seconds: 1 });
    await openPlayer();
    await act(async () => {
      mockPlayerProps?.onTracksReady?.({ nativeEvent: {} });
    });
    expect(mockPlayer.setSubtitleDelay).toHaveBeenLastCalledWith(1);
    await act(async () => {
      getDefaultStore().set(subtitleTimingAtom, { itemId: "x", seconds: 1 });
    });
    expect(mockPlayer.setSubtitleDelay).toHaveBeenLastCalledWith(0);
  });

  // Fast forward and rewind from a headset or the notification follow the
  // user's skip times, not a fixed +30 and -10 s.
  test("hands the session the user's skip settings", async () => {
    Object.assign(mockSettings, { forwardSkipTime: 15, rewindSkipTime: 30 });
    try {
      await openPlayer();

      expect(mockPlayerProps?.sessionSkipSeconds).toEqual({
        forward: 15,
        backward: 30,
      });
    } finally {
      for (const key of ["forwardSkipTime", "rewindSkipTime"])
        delete (mockSettings as Record<string, unknown>)[key];
    }
  });

  describe("on TV, where the controls re-negotiate the stream through the page", () => {
    beforeEach(() => stubReactNative({ isTV: true }));
    afterEach(() => stubReactNative());

    // The remote's keys go to JS on TV. An active session took Play/Pause
    // again and undid the toggle.
    test("leaves background playback off", async () => {
      await openPlayer();

      expect(mockPlayerProps?.backgroundPlayback).toBe(false);
    });

    test("restarts from the start position when the bitrate changes before MPV has a position", async () => {
      await openPlayer();
      await act(async () => mockControlsProps?.onBitrateChange?.(4_000_000));

      expect(restartPosition()).toBe(String(RESUME_TICKS));
    });

    test("restarts from the start position when the audio track of a transcode changes before MPV has a position", async () => {
      mockTranscodingUrl = "/videos/item-1/master.m3u8";
      await openPlayer();
      await act(async () => mockControlsProps?.onAudioIndexChange?.(2));

      expect(restartPosition()).toBe(String(RESUME_TICKS));
    });

    // The server counts one reference per negotiation, and a shared channel
    // keeps its LiveStreamId across them: a stream negotiated again in place
    // and never given back holds the tuner after the last viewer has left.
    test("gives back the live stream of every negotiation when the subtitles are refreshed", async () => {
      api.mock.onGet(/\/Items\/item-1/).reply(200, {
        Id: "item-1",
        Type: "TvChannel",
        UserData: {},
      });
      mockStreamHold.liveStreamId = "live-1";
      await openPlayer();
      await act(async () => {
        await mockControlsProps?.onRefreshSubtitleTracks?.();
      });
      await leavePlayer();

      screen.unmount();
      await waitFor(() => expect(liveStreamReleases()).toHaveLength(2));

      expect(liveStreamReleases()).toEqual(["live-1", "live-1"]);
    });

    // A remote Stop leaves the page up when there is no screen to go back
    // to. A refresh it overtook must not come back with a stream that plays
    // again after the Stop and holds the channel's tuner.
    test("neither plays nor holds a stream negotiated past a remote Stop", async () => {
      api.mock.onGet(/\/Items\/item-1/).reply(200, {
        Id: "item-1",
        Type: "TvChannel",
        UserData: {},
      });
      mockStreamHold.liveStreamId = "live-1";
      await openPlayer();
      const mounts = mockPlayerMounts;
      mockStreamHold.held = true;

      // One act for the whole refresh, which straddles the Stop: its state
      // updates must not land outside it.
      await act(async () => {
        const refreshing = mockControlsProps?.onRefreshSubtitleTracks?.();
        while (!mockStreamHold.release) {
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
        mockSocketCommands.stopPlayback?.();
        mockStreamHold.release();
        await refreshing;
      });

      expect(liveStreamReleases()).toEqual(["live-1", "live-1"]);
      expect(mockPlayerMounts).toBe(mounts);
    });

    test("restarts from where playback is once MPV has reported a position", async () => {
      await openPlayer();
      await tick(1200);
      await act(async () => mockControlsProps?.onBitrateChange?.(4_000_000));

      expect(restartPosition()).toBe("12000000000");
    });
  });

  // What a top shelf play link or a remote Play command opens the route with.
  test("resumes at the item's stored position when the route carries none", async () => {
    mockParams.playbackPosition = "";
    try {
      await openPlayer();
      expect(mockPlayerProps?.source?.startPosition).toBe(1158);

      await tick(0);
      await leavePlayer();

      expect(stopReports()[0].PositionTicks).toBe(RESUME_TICKS);
    } finally {
      mockParams.playbackPosition = String(RESUME_TICKS);
    }
  });

  // Ticks queued behind a busy JS thread are handled back to back, and none
  // of them sees a shared value the one before wrote, so a time kept there
  // cannot hold progress reports to one every ten seconds or route writes to
  // one every thirty.
  describe("when the ticks of a held up JS thread arrive together", () => {
    test("reports progress once and writes the route once when both are due", async () => {
      await openPlayer();
      await tick(1200);
      mockReportProgress.mockClear();
      mockRouter.setParams.mockClear();

      await pileUp([1231, 1232, 1233, 1234, 1235], Date.now() + 31_000);

      expect(mockReportProgress).toHaveBeenCalledTimes(1);
      expect(mockRouter.setParams).toHaveBeenCalledTimes(1);
    });

    // The end of a seek is reported and written at once, whatever the
    // intervals say, and the mark that asks for it cannot be a shared value
    // either.
    test("reports the end of a seek once", async () => {
      await openPlayer();
      await tick(1200);
      mockReportProgress.mockClear();
      mockRouter.setParams.mockClear();

      await act(async () => mockSeekReaction?.(false, true));
      await pileUp([600, 601, 602]);

      expect(mockReportProgress).toHaveBeenCalledTimes(1);
      expect(mockRouter.setParams).toHaveBeenCalledTimes(1);
    });

    test("leaves ticks that are not due alone", async () => {
      await openPlayer();
      await tick(1200);
      mockReportProgress.mockClear();
      mockRouter.setParams.mockClear();

      await pileUp([1201, 1202, 1203]);

      expect(mockReportProgress).not.toHaveBeenCalled();
      expect(mockRouter.setParams).not.toHaveBeenCalled();
    });
  });

  test("asks the server for the app language on the stream", async () => {
    // A Jellyfin 12 server localizes what it answers from this header. One
    // tag and no list: mpv takes its headers comma separated.
    await openPlayer();

    expect(mockPlayerProps?.source?.headers).toEqual({
      "Accept-Language": "sv",
      Authorization: 'MediaBrowser Token="SECRET_TOKEN"',
    });
  });

  test("reports 0 for an item that starts at the beginning", async () => {
    mockParams.playbackPosition = "0";
    try {
      await openPlayer();
      await tick(0);
      await leavePlayer();

      expect(stopReports()[0].PositionTicks).toBe(0);
    } finally {
      mockParams.playbackPosition = String(RESUME_TICKS);
    }
  });

  // The synchronous read is a round trip to the audio server on iOS, which
  // can hold the JS thread for seconds in the middle of playback.
  test("reads the volume off the JS thread for a remote volume step", async () => {
    await openPlayer();
    mockVolumeCalls.length = 0;

    await act(async () => {
      await mockSocketCommands.volumeDown?.();
    });

    expect(mockVolumeCalls).toEqual(["async read", "set 0.30"]);
  });

  // Two commands sent back to back both read the volume before the first one
  // landed, and the second one added nothing.
  test("makes two steps of two volume commands sent back to back", async () => {
    await openPlayer();
    mockVolumeCalls.length = 0;

    await act(async () => {
      await Promise.all([
        mockSocketCommands.volumeUp?.(),
        mockSocketCommands.volumeUp?.(),
      ]);
    });

    expect(mockVolumeCalls).toEqual(["async read", "set 0.50", "set 0.60"]);
  });
});

describe("a phone as the remote", () => {
  beforeEach(() => {
    jest.spyOn(console, "log").mockImplementation(() => {});
    mockPlayerProps = null;
    mockTranscodingUrl = undefined;
    mockInFront = true;
    mockNextItem = null;
    mockStreams = [
      { Type: "Audio", Index: 1, Language: "eng", Codec: "aac" },
      { Type: "Audio", Index: 2, Language: "dan", Codec: "aac" },
      { Type: "Subtitle", Index: 3, Language: "eng", Codec: "subrip" },
    ];
    for (const mock of [
      mockRouter.setParams,
      mockRouter.replace,
      mockRouter.back,
      mockReportProgress,
      mockPlayer.seekTo,
      mockPlayer.disableSubtitles,
    ]) {
      mock.mockClear();
    }
    api.mock.reset();
    api.mock.onGet(/\/Items\/item-1/).reply(200, {
      Id: "item-1",
      Type: "Episode",
      RunTimeTicks: RUNTIME_TICKS,
      UserData: { PlaybackPositionTicks: RESUME_TICKS },
    });
    api.mock.onPost(/\/Sessions\/Playing/).reply(204);
  });

  afterEach(async () => {
    screen.unmount();
    await waitFor(() => expect(stopReports()).toHaveLength(1));
    mockStreams = [];
    mockNextItem = null;
    mockInFront = true;
    jest.restoreAllMocks();
  });

  /** The player with a command run while a panel is up, and the panel gone after. */
  const throughPanel = async (command: () => void) => {
    const view = await render(<DirectPlayerPage />, {
      wrapper: withQueryClient,
    });
    await waitFor(() => expect(startReports()).toHaveLength(1));
    mockInFront = false;
    await view.rerender(<DirectPlayerPage />);
    await act(async () => command());
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    mockInFront = true;
    await view.rerender(<DirectPlayerPage />);
  };

  // Sent from a phone, a play names no track, and the remote has to show one.
  test("reports the audio the server chose", async () => {
    await openPlayer();
    expect(JSON.parse(startReports()[0].data)).toMatchObject({
      AudioStreamIndex: 1,
    });
  });

  test("a second stop doesn't step back past the page under the player", async () => {
    await openPlayer();
    await act(async () => {
      mockSocketCommands.stopPlayback?.();
      mockSocketCommands.stopPlayback?.();
    });
    expect(
      mockRouter.back.mock.calls.length + mockRouter.replace.mock.calls.length,
    ).toBe(1);
  });

  // A paused player ticks no more: the remote would never hear where it went.
  test("a seek is reported at once, and stays inside the video", async () => {
    await openPlayer();
    await act(async () => mockSocketCommands.seekPlayback?.(6_000_000_000));
    expect(mockPlayer.seekTo).toHaveBeenLastCalledWith(600);
    expect(mockReportProgress).toHaveBeenLastCalledWith(
      expect.objectContaining({ PositionTicks: 6_000_000_000 }),
      expect.anything(),
    );
    await act(async () => mockSocketCommands.seekPlayback?.(RUNTIME_TICKS * 2));
    expect(mockPlayer.seekTo).toHaveBeenLastCalledWith(3400);
  });

  test("subtitles go off, and the route knows it", async () => {
    await openPlayer();
    await act(async () => mockSocketCommands.setSubtitleStreamIndex?.(-1));
    expect(mockRouter.setParams).toHaveBeenCalledWith({ subtitleIndex: "-1" });
    expect(mockPlayer.disableSubtitles).toHaveBeenCalled();
  });

  test("a track the file does not have changes nothing", async () => {
    await openPlayer();
    mockRouter.setParams.mockClear();
    await act(async () => {
      mockSocketCommands.setSubtitleStreamIndex?.(9);
      mockSocketCommands.setAudioStreamIndex?.(3);
    });
    expect(mockRouter.setParams).not.toHaveBeenCalled();
  });

  // The panel took the replace, and the player under it went on as before.
  test("a transcode's new audio closes an open panel first", async () => {
    mockTranscodingUrl = "/videos/item-1/master.m3u8";
    await throughPanel(() => mockSocketCommands.setAudioStreamIndex?.(2));
    expect(mockRouter.replace).toHaveBeenCalledTimes(1);
    expect(String(mockRouter.replace.mock.calls[0][0])).toContain(
      "audioIndex=2",
    );
  });

  test("the next episode closes an open panel first", async () => {
    mockNextItem = { Id: "item-2", Type: "Episode" };
    await throughPanel(() => mockSocketCommands.nextTrack?.());
    expect(String(mockRouter.replace.mock.calls[0][0])).toContain(
      "itemId=item-2",
    );
  });

  test("a video sent from another device takes this one's place", async () => {
    const req = { itemId: "other", offline: false, playbackPositionTicks: 7 };
    expect(playInOpenPlayer(req)).toBe(false);
    await openPlayer();
    await act(async () => expect(playInOpenPlayer(req)).toBe(true));
    expect(mockRouter.replace).toHaveBeenCalledWith(
      expect.stringContaining("itemId=other"),
    );
    await screen.unmount();
    expect(playInOpenPlayer(req)).toBe(false);
  });

  test("another device can go on with the video", async () => {
    await openPlayer();
    await announcePlaying();
    await tick(1300);
    expect(readLocalPlayback()).toMatchObject({
      item: { Id: "item-1" },
      positionTicks: 1300 * 10_000_000,
      audioIndex: 1,
    });
  });

  test("Stop leaves the player, also from under a panel", async () => {
    await throughPanel(() => mockSocketCommands.stopPlayback?.());
    expect(mockRouter.back).toHaveBeenCalledTimes(2);
  });
});

describe("direct player subtitles", () => {
  beforeEach(() => {
    jest.spyOn(console, "log").mockImplementation(() => {});
    mockPlayer.setSubtitleTrack.mockClear();
    mockPlayer.disableSubtitles.mockClear();
    const embedded = (Index: number, Language: string) => ({
      Type: "Subtitle",
      Index,
      Language,
      Codec: "subrip",
      IsTextSubtitleStream: true,
      DeliveryMethod: "Embed",
    });
    mockDownloads = {
      "item-1": {
        item: { Id: "item-1", Type: "Episode", RunTimeTicks: RUNTIME_TICKS },
        mediaSource: {
          Id: "source-1",
          MediaStreams: [
            { Type: "Video", Index: 0 },
            { Type: "Audio", Index: 1, Language: "eng" },
            embedded(2, "eng"),
            embedded(3, "fre"),
          ],
        },
        videoFilePath: "file:///downloads/item-1.mkv",
        userData: {
          audioStreamIndex: 1,
          subtitleStreamIndex: 3,
          isTranscoded: false,
        },
      },
    };
    mockParams.offline = "true";
  });

  afterEach(() => {
    mockDownloads = {};
    mockParams.offline = "false";
    mockParams.subtitleIndex = "";
  });

  /** Opens the player and lets MPV announce its track list. */
  const openWithTracks = async () => {
    await render(<DirectPlayerPage />, { wrapper: withQueryClient });
    await waitFor(() => expect(screen.getByTestId("mpv-view")).toBeTruthy());
    await act(async () => {
      mockPlayerProps?.onTracksReady?.({ nativeEvent: {} } as Parameters<
        NonNullable<MpvPlayerViewProps["onTracksReady"]>
      >[0]);
    });
  };

  // French is the second embedded subtitle of the file, so MPV's track 2.
  test("starts a download on the subtitle it was downloaded with", async () => {
    await openWithTracks();

    await waitFor(() =>
      expect(mockPlayer.setSubtitleTrack).toHaveBeenLastCalledWith(2),
    );
  });

  test("starts a download on the subtitle the route asks for", async () => {
    mockParams.subtitleIndex = "-1";
    await openWithTracks();

    await waitFor(() => expect(mockPlayer.disableSubtitles).toHaveBeenCalled());
    expect(mockPlayer.setSubtitleTrack).not.toHaveBeenCalled();
  });

  // Play on the TV's Home names no track, and an account that always wants
  // English got none.
  describe("while streaming", () => {
    const audio = { Type: "Audio", Index: 1, Language: "eng" };
    const english = {
      Type: "Subtitle",
      Index: 2,
      Language: "eng",
      Codec: "subrip",
      DeliveryMethod: "Embed",
    };
    const episode = (Id: string, MediaStreams: object[]) => ({
      Id,
      Type: "Episode",
      RunTimeTicks: RUNTIME_TICKS,
      MediaSources: [{ Id: "source-1", MediaStreams }],
    });

    beforeEach(() => {
      mockParams.offline = "false";
      Object.assign(mockSettings, {
        subtitleMode: "Always",
        defaultSubtitleLanguage: { ThreeLetterISOLanguageName: "eng" },
        rememberSubtitleSelections: true,
      });
      mockRouter.setParams.mockClear();
      mockRouter.replace.mockClear();
      api.mock.reset();
      api.mock.onPost(/\/Sessions\/Playing/).reply(204);
    });

    afterEach(() => {
      mockStreams = [];
      mockNextItem = null;
      for (const key of Object.keys(mockSettings)) {
        delete (mockSettings as Record<string, unknown>)[key];
      }
    });

    const play = async (streams: object[]) => {
      mockStreams = streams;
      api.mock
        .onGet(/\/Items\/item-1/)
        .reply(200, episode("item-1", mockStreams));
      await openWithTracks();
    };

    test("starts on the viewer's usual subtitle when the route names none", async () => {
      await play([audio, english]);
      await waitFor(() =>
        expect(mockPlayer.setSubtitleTrack).toHaveBeenLastCalledWith(1),
      );
      expect(mockRouter.setParams).toHaveBeenCalledWith({
        audioIndex: "",
        subtitleIndex: "2",
      });
    });

    test("leaves them off when the route says so", async () => {
      mockParams.subtitleIndex = "-1";
      await play([audio, english]);
      await waitFor(() =>
        expect(mockPlayer.disableSubtitles).toHaveBeenCalled(),
      );
      expect(mockPlayer.setSubtitleTrack).not.toHaveBeenCalled();
    });

    test("the next episode has them again after one without any", async () => {
      await play([audio]);
      mockNextItem = episode("item-2", [audio, english]);
      await screen.rerender(<DirectPlayerPage />);
      await act(async () => mockSocketCommands.nextTrack?.());
      expect(String(mockRouter.replace.mock.calls[0][0])).toContain(
        "subtitleIndex=2",
      );
    });
  });
});

describe("direct player quality", () => {
  beforeEach(() => {
    jest.spyOn(console, "log").mockImplementation(() => {});
    mockAskedBitrates.length = 0;
    api.mock.reset();
    api.mock.onGet(/\/Items\/item-1/).reply(200, {
      Id: "item-1",
      Type: "Movie",
      RunTimeTicks: RUNTIME_TICKS,
    });
    api.mock.onPost(/\/Sessions\/Playing/).reply(204);
  });

  afterEach(async () => {
    screen.unmount();
    await waitFor(() => expect(stopReports()).toHaveLength(1));
    mockParams.bitrateValue = "";
    delete mockSettings.defaultBitrate;
    jest.restoreAllMocks();
  });

  test("asks the server for what Auto measures", async () => {
    mockParams.bitrateValue = "auto";

    await openPlayer();

    expect(mockAskedBitrates).toEqual([12_000_000]);
  });

  // What Live TV asks for, whatever the default quality.
  test("asks for no cap under Max", async () => {
    mockSettings.defaultBitrate = { key: "8 Mb/s", value: 8_000_000 };
    mockParams.bitrateValue = "max";

    await openPlayer();

    expect(mockAskedBitrates).toEqual([undefined]);
  });

  // A Play command from another client, or a Top Shelf or TV recommendation
  // tile where the native player is off, opens the route with no quality.
  test("asks for the default quality when the route names none", async () => {
    mockSettings.defaultBitrate = { key: "8 Mb/s", value: 8_000_000 };

    await openPlayer();

    expect(mockAskedBitrates).toEqual([8_000_000]);
  });

  test("measures the default quality when it is Auto", async () => {
    mockSettings.defaultBitrate = { key: "Auto", value: undefined };

    await openPlayer();

    expect(mockAskedBitrates).toEqual([12_000_000]);
  });

  test("asks for a fixed quality as it is", async () => {
    mockParams.bitrateValue = "8000000";

    await openPlayer();

    expect(mockAskedBitrates).toEqual([8_000_000]);
  });

  // A Play command from another client opens a channel with no quality: it
  // played at the default, where every other way in plays it uncapped.
  test("asks for no cap for live television whose route names no quality", async () => {
    mockSettings.defaultBitrate = { key: "8 Mb/s", value: 8_000_000 };
    api.mock.onGet(/\/Items\/item-1/).reply(200, {
      Id: "item-1",
      Type: "TvChannel",
    });

    await openPlayer();

    expect(mockAskedBitrates).toEqual([undefined]);
  });

  // On TV a track change asks the route for another stream: it named the
  // default quality there, and the live channel came back capped at it.
  test("keeps live television uncapped when a track change asks for another stream", async () => {
    stubReactNative({ isTV: true });
    mockSettings.defaultBitrate = { key: "8 Mb/s", value: 8_000_000 };
    api.mock.onGet(/\/Items\/item-1/).reply(200, {
      Id: "item-1",
      Type: "TvChannel",
    });
    mockRouter.replace.mockClear();
    try {
      await openPlayer();
      await act(async () => mockControlsProps?.onSubtitleIndexChange?.(3));
    } finally {
      stubReactNative();
    }

    expect(mockRouter.replace).toHaveBeenCalledTimes(1);
    const [href] = mockRouter.replace.mock.calls[0];
    expect(
      new URLSearchParams(String(href).split("?")[1]).get("bitrateValue"),
    ).toBe("max");
  });

  // The audio track of a transcode needs another stream too, asked the same way.
  test("keeps live television uncapped when its audio track asks for another stream", async () => {
    stubReactNative({ isTV: true });
    mockTranscodingUrl = "/videos/item-1/master.m3u8";
    mockSettings.defaultBitrate = { key: "8 Mb/s", value: 8_000_000 };
    api.mock.onGet(/\/Items\/item-1/).reply(200, {
      Id: "item-1",
      Type: "TvChannel",
    });
    mockRouter.replace.mockClear();
    try {
      await openPlayer();
      await act(async () => mockControlsProps?.onAudioIndexChange?.(2));
    } finally {
      stubReactNative();
      mockTranscodingUrl = undefined;
    }

    expect(mockRouter.replace).toHaveBeenCalledTimes(1);
    const [href] = mockRouter.replace.mock.calls[0];
    expect(
      new URLSearchParams(String(href).split("?")[1]).get("bitrateValue"),
    ).toBe("max");
  });
});

describe("a player left while its stream is negotiated", () => {
  beforeEach(() => {
    jest.spyOn(console, "log").mockImplementation(() => {});
    api.mock.reset();
    api.mock.onGet(/\/Items\/item-1/).reply(200, {
      Id: "item-1",
      Type: "TvChannel",
    });
    api.mock.onPost().reply(204);
    mockStreamHold.held = true;
    mockStreamHold.liveStreamId = "live-1";
  });

  afterEach(() => {
    mockStreamHold.held = false;
    mockStreamHold.release = undefined;
    mockStreamHold.liveStreamId = undefined;
    jest.restoreAllMocks();
  });

  // The live stream the server opened for it came back after the page was
  // gone: nothing closed it, and it held its tuner until the server reaped it.
  test("closes the live stream that comes back after it", async () => {
    await render(<DirectPlayerPage />, { wrapper: withQueryClient });
    await waitFor(() => expect(mockStreamHold.release).toBeDefined());
    await screen.unmount();

    await act(async () => mockStreamHold.release?.());

    await waitFor(() =>
      expect(
        api.mock.history.post.map((request) => request.url ?? ""),
      ).toContainEqual(
        expect.stringContaining("/LiveStreams/Close?liveStreamId=live-1"),
      ),
    );
    expect(startReports()).toHaveLength(0);
  });
});

describe("watching together", () => {
  beforeEach(() => {
    jest.spyOn(console, "log").mockImplementation(() => {});
    api.mock.reset();
    api.mock.onGet(/\/Items\/item-1/).reply(200, {
      Id: "item-1",
      Type: "Movie",
      RunTimeTicks: RUNTIME_TICKS,
    });
    api.mock.onPost().reply(204);
    mockSync.enabled = true;
    mockSync.group = { GroupId: "group-1" };
    mockSync.stopWatching.mockClear();
  });
  afterEach(() => {
    mockSync.enabled = false;
    mockSync.group = null;
    getDefaultStore().set(sleepTimerAtom, null);
    jest.restoreAllMocks();
  });

  const announceReady = () =>
    act(async () => {
      await mockPlayerProps?.onPlaybackStateChange?.({
        nativeEvent: { isReadyToSeek: true },
      } as Parameters<
        NonNullable<MpvPlayerViewProps["onPlaybackStateChange"]>
      >[0]);
    });

  test("the video waits for the group, and says once it can play", async () => {
    await openPlayer();
    expect(mockPlayerProps?.source?.autoplay).toBe(false);
    expect(mockPlayerProps?.syncPlay).toEqual(
      expect.objectContaining({ groupId: "group-1", hasNext: true }),
    );
    expect(mockGroupPlayer?.getState()).toEqual(
      expect.objectContaining({ itemId: "item-1", isReady: false }),
    );
    await announceReady();
    expect(mockGroupPlayer?.getState()).toEqual(
      expect.objectContaining({ isReady: true }),
    );
    expect(mockSync.notifyReady).toHaveBeenCalled();
  });

  test("the buttons ask for everybody, and leave this player to the answer", async () => {
    await openPlayer();
    await act(async () => mockControlsProps?.togglePlay());
    expect(mockSync.requestUnpause).toHaveBeenCalledTimes(1);
    await announcePlaying();
    await act(async () => mockControlsProps?.togglePlay());
    expect(mockSync.requestPause).toHaveBeenCalledTimes(1);
    await act(async () => mockControlsProps?.seek(90_000));
    expect(mockSync.requestSeek).toHaveBeenCalledWith(900_000_000);
    await act(async () => mockSocketCommands.nextTrack?.());
    expect(mockSync.requestNext).toHaveBeenCalledTimes(1);

    expect(mockPlayer.play).not.toHaveBeenCalled();
    expect(mockPlayer.pause).not.toHaveBeenCalled();
    expect(mockPlayer.seekTo).not.toHaveBeenCalled();
    // Everybody watches at the same speed.
    expect(mockControlsProps?.setPlaybackSpeed).toBeUndefined();
  });

  test("the group's command runs in the view, at its time", async () => {
    await openPlayer();
    await act(async () =>
      mockGroupPlayer?.scheduleCommand?.(
        {
          GroupId: "group-1",
          PlaylistItemId: "entry-1",
          Command: "Unpause",
          PositionTicks: 900_000_000,
        } as never,
        123_456,
      ),
    );
    expect(mockPlayer.applySyncPlayCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        command: "Unpause",
        executeAtMs: 123_456,
        positionSec: 90,
      }),
    );
  });

  test("a stop by somebody else says why, and an episode's number stands there otherwise", async () => {
    mockSync.group = { GroupId: "group-1", GroupName: "Movie night" };
    mockSync.groupState = "Paused";
    const view = await render(<DirectPlayerPage />, {
      wrapper: withQueryClient,
    });
    await waitFor(() => expect(startReports()).toHaveLength(1));
    expect(mockControlsProps?.group?.status).toBe(
      "syncplay.states.Paused · Movie night",
    );
    mockSync.groupState = "Playing";
    await view.rerender(<DirectPlayerPage />);
    expect(mockControlsProps?.group?.status).toBeUndefined();
    await view.unmount();
  });

  test("leaving the player lets the others go on without it", async () => {
    await openPlayer();
    await screen.unmount();
    expect(mockSync.stopWatching).toHaveBeenCalledTimes(1);
    expect(mockGroupPlayer).toBeNull();
  });

  // Another quality opens a new screen, whose predecessor goes first.
  test("a new screen in this one's place keeps following the group", async () => {
    const view = await render(<DirectPlayerPage key='1' />, {
      wrapper: withQueryClient,
    });
    await waitFor(() => expect(mockGroupPlayer).not.toBeNull());
    await view.rerender(<DirectPlayerPage key='2' />);
    await waitFor(() => expect(mockGroupPlayer).not.toBeNull());
    expect(mockSync.stopWatching).not.toHaveBeenCalled();
    await view.unmount();
    expect(mockSync.stopWatching).toHaveBeenCalledTimes(1);
  });

  // Android closes picture in picture with the view it is of.
  test("the group's next video goes into the same view, still in its small window and locked", async () => {
    api.mock.onGet(/\/Items\/item-2/).reply(200, {
      Id: "item-2",
      Type: "Movie",
      RunTimeTicks: RUNTIME_TICKS,
    });
    const view = await render(<DirectPlayerPage />, {
      wrapper: withQueryClient,
    });
    await waitFor(() => expect(startReports()).toHaveLength(1));
    await announceReady();
    await act(async () => mockControlsProps?.setLocked?.(true));
    const pictureInPicture = (isActive: boolean) =>
      act(async () =>
        mockPlayerProps?.onPictureInPictureChange?.({
          nativeEvent: { isActive },
        }),
      );
    await pictureInPicture(true);
    const mounts = mockPlayerMounts;
    mockRouter.setParams.mockClear();
    mockRouter.replace.mockClear();

    const before = { ...mockParams };
    const request = { itemId: "item-2", offline: false };
    await act(async () =>
      expect(playInOpenPlayer({ ...request, playbackPositionTicks: 0 })).toBe(
        true,
      ),
    );
    expect(mockPlayer.pause).toHaveBeenCalled();
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(mockRouter.setParams).toHaveBeenCalledTimes(1);
    Object.assign(mockParams, mockRouter.setParams.mock.calls[0][0]);
    mockStreamHold.held = true;
    mockControlsProps = null;
    await view.rerender(<DirectPlayerPage />);
    await waitFor(() => expect(mockStreamHold.release).toBeDefined());
    expect(screen.getByTestId("mpv-view")).toBeTruthy();
    expect(mockPlayerProps?.syncPlay).not.toBeNull();
    await act(async () => {
      mockStreamHold.held = false;
      mockStreamHold.release?.();
    });
    await waitFor(() =>
      expect(mockPlayerProps?.source?.url).toContain("item-2"),
    );

    expect(mockPlayerMounts).toBe(mounts);
    // Not only as a prop, which Android holds back there.
    expect(mockPlayer.updateInPictureInPicture).toHaveBeenLastCalledWith(
      expect.objectContaining({
        source: expect.objectContaining({
          url: expect.stringContaining("item-2"),
        }),
        syncPlay: expect.objectContaining({ groupId: "group-1" }),
      }),
    );
    expect(mockGroupPlayer?.getState()).toEqual(
      expect.objectContaining({ itemId: "item-2", isReady: false }),
    );
    expect(mockSync.stopWatching).not.toHaveBeenCalled();
    expect(mockControlsProps).toBeNull();
    await pictureInPicture(false);
    expect((mockControlsProps as ControlsProps | null)?.locked).toBe(true);

    // The same video from the start: its URL is the same, so a new screen.
    await act(async () => playInOpenPlayer(request));
    expect(mockRouter.replace).toHaveBeenCalledTimes(1);
    await view.unmount();
    Object.assign(mockParams, before);
    mockStreamHold.release = undefined;
  });

  test("a next video that fails leaves the small window for the one after it", async () => {
    api.mock.onGet(/\/Items\/broken/).reply(500);
    const view = await render(<DirectPlayerPage />, {
      wrapper: withQueryClient,
    });
    await waitFor(() => expect(startReports()).toHaveLength(1));
    const pictureInPicture = (isActive: boolean) =>
      act(async () =>
        mockPlayerProps?.onPictureInPictureChange?.({
          nativeEvent: { isActive },
        }),
      );
    await pictureInPicture(true);
    const errors = jest.spyOn(console, "error").mockImplementation(() => {});
    mockErrorProps.onRetry = undefined;
    const { itemId } = mockParams;
    mockParams.itemId = "broken";
    await view.rerender(<DirectPlayerPage />);
    await waitFor(() => expect(mockGroupPlayer).toBeNull());
    await act(async () => {});
    expect(screen.getByTestId("mpv-view")).toBeTruthy();
    // Said once somebody looks.
    await pictureInPicture(false);
    await waitFor(() => expect(mockErrorProps.onRetry).toBeDefined());
    mockParams.itemId = itemId;
    errors.mockRestore();
    await view.unmount();
  });

  test("the group's Stop closes the small window too", async () => {
    await openPlayer();
    await act(async () => {
      await mockGroupPlayer?.stop?.();
    });
    expect(mockPlayer.stopPictureInPicture).toHaveBeenCalledTimes(1);
  });

  test("a sleep timer ends as the group begins", async () => {
    getDefaultStore().set(sleepTimerAtom, {
      endsAt: Date.now() + 1e6,
    } as never);
    await openPlayer();
    expect(getDefaultStore().get(sleepTimerAtom)).toBeNull();
  });
});
