import { render } from "@testing-library/react-native";
import {
  NO_REMOTE_TARGET,
  type RemoteTargetState,
} from "@/modules/mpv-player/src/cast/Cast.types";
import { writeErrorLog } from "@/utils/log";
import { MusicPlaybackEngine } from "./MusicPlaybackEngine";

const mockContext = {
  isPlayerReady: false,
  setProgress: () => undefined,
  setDuration: () => undefined,
  setIsPlaying: () => undefined,
  reportProgress: jest.fn(),
  onTrackEnd: () => undefined,
  syncFromTrackPlayer: () => undefined,
  triggerLookahead: () => undefined,
  trackLeftAt: jest.fn(),
};

const mockDeleteTrack = jest.fn(async (_id: string) => undefined);
let mockActiveTrack: { id: string; url: string } | undefined;

const mockHooks = {
  useProgress: jest.fn(() => ({ position: 0, duration: 0 })),
  usePlaybackState: jest.fn(() => ({ state: "none" })),
  useActiveTrack: jest.fn(() => undefined),
  playWhenReady: true,
  getPlayWhenReady: jest.fn(
    async (): Promise<boolean> => mockHooks.playWhenReady,
  ),
  retry: jest.fn(async () => undefined),
  subscribed: [] as string[],
  handlers: new Map<string, (event: unknown) => unknown>(),
};

jest.mock(
  "react-native-track-player",
  () => ({
    __esModule: true,
    Event: {
      PlaybackActiveTrackChanged: "playback-active-track-changed",
      PlaybackError: "playback-error",
    },
    State: { Playing: "playing" },
    useProgress: (...args: unknown[]) =>
      (mockHooks.useProgress as (...a: unknown[]) => unknown)(...args),
    usePlaybackState: () => mockHooks.usePlaybackState(),
    useActiveTrack: () => mockHooks.useActiveTrack(),
    default: {
      getActiveTrack: async () => mockActiveTrack,
      skipToNext: async () => undefined,
      getPlayWhenReady: () => mockHooks.getPlayWhenReady(),
      retry: () => mockHooks.retry(),
      addEventListener: (
        event: string,
        handler: (event: unknown) => unknown,
      ) => {
        mockHooks.subscribed.push(event);
        mockHooks.handlers.set(event, handler);
        return { remove: () => undefined };
      },
    },
  }),
  { virtual: true },
);
let mockTarget: RemoteTargetState = NO_REMOTE_TARGET;
jest.mock("@/modules/mpv-player/src/cast", () => ({
  remoteTarget: () => mockTarget,
}));
jest.mock("@/utils/log", () => ({ writeErrorLog: jest.fn() }));
jest.mock("@/providers/AudioStorage", () => ({
  audioStorageEvents: { on: () => undefined, off: () => undefined },
  deleteTrack: (id: string) => mockDeleteTrack(id),
  getLocalPath: () => null,
  isPermanentlyDownloaded: (id: string) => id === "downloaded",
}));
jest.mock("@/providers/MusicPlayerProvider", () => ({
  useMusicPlayer: () => mockContext,
}));

beforeEach(() => {
  mockContext.isPlayerReady = false;
  mockHooks.useProgress.mockClear();
  mockHooks.usePlaybackState.mockClear();
  mockHooks.useActiveTrack.mockClear();
  mockHooks.subscribed = [];
  mockContext.reportProgress.mockClear();
  mockContext.trackLeftAt.mockClear();
  mockHooks.handlers.clear();
  mockHooks.playWhenReady = true;
  mockHooks.retry.mockClear();
  jest.mocked(writeErrorLog).mockClear();
  mockTarget = NO_REMOTE_TARGET;
});

describe("MusicPlaybackEngine", () => {
  // The hooks read the native state once on mount and swallow the rejection
  // when there is no player, so mounting them early leaves a player that was
  // reattached later showing as paused.
  test("polls the native player only once it is ready", async () => {
    const screen = await render(<MusicPlaybackEngine />);

    expect(mockHooks.useProgress).not.toHaveBeenCalled();
    expect(mockHooks.usePlaybackState).not.toHaveBeenCalled();
    expect(mockHooks.useActiveTrack).not.toHaveBeenCalled();

    mockContext.isPlayerReady = true;
    await screen.rerender(<MusicPlaybackEngine />);

    expect(mockHooks.useProgress).toHaveBeenCalled();
    expect(mockHooks.usePlaybackState).toHaveBeenCalled();
    expect(mockHooks.useActiveTrack).toHaveBeenCalled();
  });

  // The first track change comes right after the first add, before the player
  // is reported ready.
  test("listens for track changes and errors from the start", async () => {
    await render(<MusicPlaybackEngine />);

    expect(mockHooks.subscribed).toEqual([
      "playback-active-track-changed",
      "playback-error",
    ]);
  });

  test("keeps the listeners when the polling hooks mount", async () => {
    const screen = await render(<MusicPlaybackEngine />);
    mockContext.isPlayerReady = true;
    await screen.rerender(<MusicPlaybackEngine />);

    expect(mockHooks.subscribed).toHaveLength(2);
  });

  // The heartbeat goes every 10 s of position. A new track starts again from 0, and its heartbeats
  // waited until it passed where the last one had been reported: minutes of the server showing nothing new.
  test("offers heartbeats again once the position went back, as at a new track", async () => {
    mockContext.isPlayerReady = true;
    const at = (position: number) =>
      mockHooks.useProgress.mockReturnValue({ position, duration: 300 });
    at(200);
    const screen = await render(<MusicPlaybackEngine />);
    expect(mockContext.reportProgress).toHaveBeenCalledTimes(1);

    at(0);
    await screen.rerender(<MusicPlaybackEngine />);
    at(10);
    await screen.rerender(<MusicPlaybackEngine />);

    expect(mockContext.reportProgress).toHaveBeenCalledTimes(2);
  });

  // The stop of the track left must say where it was left, and the polled position may already be the next one's.
  test("passes on where the native player left a track", async () => {
    await render(<MusicPlaybackEngine />);

    await mockHooks.handlers.get("playback-active-track-changed")?.({
      lastTrack: { id: "t0" },
      lastPosition: 24.6,
      track: { id: "t1", url: "file:///t1.mp3" },
    });

    expect(mockContext.trackLeftAt).toHaveBeenCalledWith("t0", 24.6);
  });

  test("a song that fails to play is deleted from the cache, never from the downloads", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    await render(<MusicPlaybackEngine />);

    for (const id of ["cached", "downloaded"]) {
      mockActiveTrack = { id, url: `file:///${id}.flac` };
      await mockHooks.handlers.get("playback-error")?.({});
    }

    expect(mockDeleteTrack.mock.calls).toEqual([["cached"]]);
    warn.mockRestore();
  });
});

// A seek right after loading a stream (a restored queue, the end of a cast)
// can fail its decoding: the error was dropped and the track stayed paused
// until a second tap played it again.
describe("a playback error on a stream", () => {
  const stream = { id: "track-1", url: "https://server/Audio/track-1/stream" };
  const emit = (event: string, payload: unknown = {}) =>
    mockHooks.handlers.get(event)?.(payload);
  const failPlayback = () =>
    emit("playback-error", {
      code: "playback-failed",
      message: "Cannot Decode",
    });

  beforeEach(async () => {
    mockActiveTrack = stream;
    await render(<MusicPlaybackEngine />);
  });

  test("is written to the log and the track is played again once", async () => {
    await failPlayback();

    expect(jest.mocked(writeErrorLog)).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ trackId: "track-1" }),
    );
    expect(mockHooks.retry).toHaveBeenCalledTimes(1);
  });

  test("leaves a track that plays without an error alone", async () => {
    await emit("playback-active-track-changed", { track: stream });

    expect(mockHooks.retry).not.toHaveBeenCalled();
    expect(jest.mocked(writeErrorLog)).not.toHaveBeenCalled();
  });

  // A seek while paused can fail the same way.
  test("leaves a paused track paused", async () => {
    mockHooks.playWhenReady = false;
    await failPlayback();

    expect(jest.mocked(writeErrorLog)).toHaveBeenCalledTimes(1);
    expect(mockHooks.retry).not.toHaveBeenCalled();
  });

  test("does not loop when the track fails again", async () => {
    await failPlayback();
    await failPlayback();

    expect(jest.mocked(writeErrorLog)).toHaveBeenCalledTimes(2);
    expect(mockHooks.retry).toHaveBeenCalledTimes(1);
  });

  // iOS reports a FailedToPlayToEnd twice (react-native-track-player 4.1.1),
  // so both errors are read before either has played.
  test("plays again once for two errors of the same failure", async () => {
    await Promise.all([failPlayback(), failPlayback()]);

    expect(mockHooks.retry).toHaveBeenCalledTimes(1);
  });

  // A hand-off to Cast pauses the phone: a pause that reaches the player while
  // the error is read wins, or the phone plays beside the receiver.
  test("leaves the phone paused when a pause lands while the error is read", async () => {
    let readPlayWhenReady: (value: boolean) => void = () => undefined;
    mockHooks.getPlayWhenReady.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          readPlayWhenReady = resolve;
        }),
    );
    const error = failPlayback();
    await new Promise((resolve) => setTimeout(resolve, 0));

    mockHooks.playWhenReady = false;
    readPlayWhenReady(true);
    await error;

    expect(mockHooks.playWhenReady).toBe(false);
  });

  // An error, then a Chromecast picked
  // in the output sheet as the network comes back. The phone played again for
  // 1.5 to 2 s before the hand-off paused it.
  test.each(["connecting", "connected"] as const)(
    "leaves the phone silent for a Cast session %s while the error is read",
    async (phase) => {
      let readPlayWhenReady: (value: boolean) => void = () => undefined;
      mockHooks.getPlayWhenReady.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            readPlayWhenReady = resolve;
          }),
      );
      const error = failPlayback();
      await new Promise((resolve) => setTimeout(resolve, 0));

      mockTarget = {
        ...NO_REMOTE_TARGET,
        state: phase,
        target: {
          kind: "cast",
          id: "receiver",
          name: "Living room",
          capabilities: { volume: true },
        },
      };
      readPlayWhenReady(true);
      await error;

      expect(jest.mocked(writeErrorLog)).toHaveBeenCalledTimes(1);
      expect(mockHooks.retry).not.toHaveBeenCalled();
    },
  );

  // The end of a cast reloads the same track each time.
  test("plays again once per load of the track", async () => {
    await failPlayback();
    await emit("playback-active-track-changed", { track: stream });
    await failPlayback();

    expect(mockHooks.retry).toHaveBeenCalledTimes(2);
  });

  // The error of a track can still be read when the next one loads, and play()
  // acts on whatever track is loaded.
  test("does not play the next track again for the error of the previous one", async () => {
    let readPlayWhenReady: (value: boolean) => void = () => undefined;
    mockHooks.getPlayWhenReady.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          readPlayWhenReady = resolve;
        }),
    );
    const previousError = failPlayback();
    await new Promise((resolve) => setTimeout(resolve, 0));

    const next = { ...stream, id: "track-2" };
    mockActiveTrack = next;
    await emit("playback-active-track-changed", { track: next });
    await failPlayback();
    readPlayWhenReady(true);
    await previousError;

    expect(mockHooks.retry).toHaveBeenCalledTimes(1);
  });
});
