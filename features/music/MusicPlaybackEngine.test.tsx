import { render } from "@testing-library/react-native";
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
