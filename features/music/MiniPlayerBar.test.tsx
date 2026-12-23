import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { createStore, Provider } from "jotai";
import { remoteSnapshotAtom } from "@/features/remote/remoteAtoms";
import type { RemoteSession } from "@/features/remote/remoteState";
import { MiniPlayerBar } from "./MiniPlayerBar";

jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);
jest.mock("@/providers/JellyfinProvider", () =>
  jest
    .requireActual("@/test-utils/jellyfinProvider")
    .makeJellyfinAtomsModule(
      jest.requireActual("@/test-utils/jellyfinApi").makeApi(),
    ),
);
jest.mock(
  "react-native-gesture-handler",
  () => jest.requireActual("@/test-utils/gestureHandler").gestureHandlerModule,
);
const mockPush = jest.fn();
jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => ({ push: mockPush }),
}));
let mockPlayer: Record<string, unknown> = {};
jest.mock("@/providers/MusicPlayerProvider", () => ({
  useMusicPlayer: () => mockPlayer,
}));

const player = (change: Record<string, unknown> = {}) => ({
  currentTrack: { Id: "one", Name: "First", Artists: ["Band"] },
  isPlaying: true,
  isLoading: false,
  progress: 50,
  duration: 200,
  togglePlayPause: jest.fn(),
  next: jest.fn(),
  stop: jest.fn(),
  ...change,
});
const show = (change?: Record<string, unknown>) => {
  mockPlayer = player(change);
  return render(
    <Provider>
      <MiniPlayerBar />
    </Provider>,
  );
};

test("is not there without a song", async () => {
  await show({ currentTrack: null });
  expect(screen.toJSON()).toBeNull();
});

test("opens the player, pauses and skips", async () => {
  await show();
  await fireEvent.press(screen.getByLabelText("music.pause"));
  expect(mockPlayer.togglePlayPause).toHaveBeenCalled();
  await fireEvent.press(screen.getByLabelText("music.next"));
  expect(mockPlayer.next).toHaveBeenCalled();
  expect(mockPush).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByLabelText("First, Band"));
  expect(mockPush).toHaveBeenCalledWith("/(auth)/now-playing");
});

// The pull down that ends the song cannot be done with a screen reader.
test("a screen reader can stop the song", async () => {
  await show();
  await fireEvent(screen.getByLabelText("First, Band"), "accessibilityAction", {
    nativeEvent: { actionName: "stop" },
  });
  expect(mockPlayer.stop).toHaveBeenCalled();
});

test("paused music leaves the room to the TV's bar, after a moment", async () => {
  jest.useFakeTimers();
  const store = createStore();
  store.set(remoteSnapshotAtom, {
    session: { Id: "tv", NowPlayingItem: { Id: "film" } } as RemoteSession,
    at: 0,
  });
  const ui = () => (
    <Provider store={store}>
      <MiniPlayerBar />
    </Provider>
  );
  mockPlayer = player();
  const view = await render(ui());
  mockPlayer = player({ isPlaying: false });
  await view.rerender(ui());
  // The button to go on is still there.
  expect(screen.getByLabelText("music.play")).toBeTruthy();
  await act(async () => jest.advanceTimersByTime(11_000));
  expect(screen.queryByLabelText("music.play")).toBeNull();

  // The TV is done.
  await act(async () => store.set(remoteSnapshotAtom, null));
  expect(screen.getByLabelText("music.play")).toBeTruthy();
  jest.useRealTimers();
});
