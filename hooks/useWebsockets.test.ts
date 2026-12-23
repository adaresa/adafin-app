import { renderHook } from "@testing-library/react-native";
import { stubReactNative } from "@/test-utils/reactNative";
import { useWebSocket } from "./useWebsockets";

const mockHandlers = new Map<string, (data: unknown) => void>();
const mockRouter = { canGoBack: () => true, back: jest.fn(), push: jest.fn() };

jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => mockRouter,
}));
const mockSubscribe = (type: string, handler: (data: unknown) => void) => {
  mockHandlers.set(type, handler);
  return () => mockHandlers.delete(type);
};
jest.mock("@/providers/WebSocketProvider", () => ({
  useWebSocketContext: () => ({ subscribe: mockSubscribe }),
}));

const props = {
  isPlayingRef: { current: true },
  offline: false,
  togglePlay: jest.fn(),
  stopPlayback: jest.fn(),
  nextTrack: jest.fn(),
  previousTrack: jest.fn(),
  rewindPlayback: jest.fn(),
  fastForwardPlayback: jest.fn(),
  seekPlayback: jest.fn(),
  volumeUp: jest.fn(),
  volumeDown: jest.fn(),
  setVolume: jest.fn(),
  toggleMute: jest.fn(),
  setAudioStreamIndex: jest.fn(),
  setSubtitleStreamIndex: jest.fn(),
};

const send = (type: string, data: unknown) => mockHandlers.get(type)?.(data);

beforeEach(() => {
  mockHandlers.clear();
  stubReactNative({ isTV: false });
});

test("leaves SyncPlay's commands to the scheduled coordinator", async () => {
  await renderHook(() => useWebSocket(props));
  expect([...mockHandlers.keys()].sort()).toEqual([
    "GeneralCommand",
    "Playstate",
  ]);
});

test("pauses only what plays, and by the state of now", async () => {
  const hook = await renderHook(
    (isPlaying: boolean) =>
      useWebSocket({ ...props, isPlayingRef: { current: isPlaying } }),
    { initialProps: true },
  );
  send("Playstate", { Command: "Pause" });
  expect(props.togglePlay).toHaveBeenCalledTimes(1);
  await hook.rerender(false);
  send("Playstate", { Command: "Pause" });
  expect(props.togglePlay).toHaveBeenCalledTimes(1);
  send("Playstate", { Command: "Unpause" });
  expect(props.togglePlay).toHaveBeenCalledTimes(2);
});

// One render saw only the last of them, when they came through state.
test("takes every command of a burst", async () => {
  await renderHook(() => useWebSocket(props));
  send("Playstate", { Command: "Seek", SeekPositionTicks: 420000000 });
  send("Playstate", { Command: "NextTrack" });
  expect(props.seekPlayback).toHaveBeenCalledWith(420000000);
  expect(props.nextTrack).toHaveBeenCalledTimes(1);
});

test("picks tracks by the server's index, -1 for no subtitles", async () => {
  await renderHook(() => useWebSocket(props));
  send("GeneralCommand", {
    Name: "SetSubtitleStreamIndex",
    Arguments: { Index: "-1" },
  });
  send("GeneralCommand", {
    Name: "SetAudioStreamIndex",
    Arguments: { Index: "0" },
  });
  send("GeneralCommand", { Name: "SetAudioStreamIndex", Arguments: {} });
  expect(props.setSubtitleStreamIndex).toHaveBeenCalledWith(-1);
  expect(props.setAudioStreamIndex.mock.calls).toEqual([[0]]);
});

test("a download played offline takes none", async () => {
  await renderHook(() => useWebSocket({ ...props, offline: true }));
  send("Playstate", { Command: "PlayPause" });
  expect(props.togglePlay).not.toHaveBeenCalled();
});

describe("GoToSettings", () => {
  test("opens the settings page in More on a phone", async () => {
    await renderHook(() => useWebSocket(props));
    send("GeneralCommand", { Name: "GoToSettings" });
    expect(mockRouter.push).toHaveBeenCalledWith("/settings");
  });

  // TV has no More tab: Settings is a tab of its own there, and the settings
  // page in More cannot be reached.
  test("opens the Settings tab on TV", async () => {
    stubReactNative({ isTV: true });
    await renderHook(() => useWebSocket(props));
    send("GeneralCommand", { Name: "GoToSettings" });
    expect(mockRouter.push).toHaveBeenCalledWith(
      "/(auth)/(tabs)/(tv-settings)",
    );
  });
});
