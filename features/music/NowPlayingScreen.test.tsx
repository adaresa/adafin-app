import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Provider } from "jotai";
import type { ReactNode } from "react";
import { NowPlayingScreen } from "./NowPlayingScreen";

jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("@/test-utils/reanimated").reanimatedModule,
  useReducedMotion: () => true,
}));
jest.mock("@/providers/JellyfinProvider", () =>
  jest
    .requireActual("@/test-utils/jellyfinProvider")
    .makeJellyfinAtomsModule(
      jest.requireActual("@/test-utils/jellyfinApi").makeApi(),
    ),
);
jest.mock("@gorhom/bottom-sheet", () => ({
  BottomSheetModalProvider: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("@/features/music/useMusicCast", () => ({
  useMusicCast: () => ({ isConnected: false }),
}));
jest.mock("@/hooks/useFavorite", () => ({
  useFavorite: () => ({ isFavorite: false, toggleFavorite: jest.fn() }),
}));
const mockBack = jest.fn();
jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => ({ back: mockBack }),
}));
const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  router: { push: (href: unknown) => mockPush(href) },
}));
jest.mock("@/modules/mpv-player/src/cast", () => ({ CastButton: () => null }));
jest.mock("@douglowder/expo-av-route-picker-view", () => ({
  ExpoAvRoutePickerView: () => null,
}));
jest.mock("@/design/components/AmbientBackdrop", () => ({
  AmbientBackdrop: () => null,
}));
let mockSheet: Record<string, unknown> = {};
jest.mock("./TrackOptionsSheet", () => ({
  TrackOptionsSheet: (props: Record<string, unknown>) => {
    mockSheet = props;
    return null;
  },
}));
jest.mock("./PlaylistPickerSheet", () => ({ PlaylistPickerSheet: () => null }));
jest.mock("./CreatePlaylistModal", () => ({ CreatePlaylistModal: () => null }));
let mockSlider: Record<string, (value: number) => void> = {};
jest.mock("react-native-awesome-slider", () => ({
  Slider: (props: Record<string, (value: number) => void>) => {
    mockSlider = props;
    return null;
  },
}));
let mockQueue: Record<string, unknown> = {};
jest.mock("@/components/common/DraggableQueueList", () => ({
  DraggableQueueList: (props: Record<string, unknown>) => {
    mockQueue = props;
    return null;
  },
}));
let mockPlayer: Record<string, unknown> = {};
jest.mock("@/providers/MusicPlayerProvider", () => ({
  useMusicPlayer: () => mockPlayer,
}));

const songs: BaseItemDto[] = [
  { Id: "one", Name: "First", Artists: ["Band"], Album: "Record" },
  { Id: "two", Name: "Second" },
  { Id: "three", Name: "Third" },
];
const player = (change: Record<string, unknown> = {}) => ({
  currentTrack: songs[0],
  queue: songs,
  queueIndex: 0,
  isPlaying: true,
  isLoading: false,
  progress: 1,
  duration: 200,
  repeatMode: "off",
  shuffleEnabled: false,
  canEditQueue: true,
  mediaSource: null,
  isTranscoding: false,
  ...Object.fromEntries(
    [
      "togglePlayPause",
      "next",
      "previous",
      "seek",
      "stop",
      "setRepeatMode",
      "toggleShuffle",
      "jumpToIndex",
      "removeFromQueue",
      "reorderQueue",
    ].map((name) => [name, jest.fn()]),
  ),
  ...change,
});
const show = (change?: Record<string, unknown>) => {
  mockPlayer = player(change);
  return render(
    <Provider>
      <NowPlayingScreen />
    </Provider>,
  );
};
const button = (name: string) => screen.getByLabelText(name);

beforeEach(() => jest.clearAllMocks());

test("shows the song and drives the player", async () => {
  await show();
  expect(screen.getByLabelText("First, Band")).toBeTruthy();

  await fireEvent.press(button("music.pause"));
  await fireEvent.press(button("music.next"));
  await fireEvent.press(button("music.shuffle"));
  await fireEvent.press(button("music.repeat.off"));
  expect(mockPlayer.togglePlayPause).toHaveBeenCalled();
  expect(mockPlayer.next).toHaveBeenCalled();
  expect(mockPlayer.toggleShuffle).toHaveBeenCalled();
  expect(mockPlayer.setRepeatMode).toHaveBeenCalledWith("all");
});

test("only goes where there is a song to go to", async () => {
  await show({ progress: 1 });
  expect(button("music.previous").props.accessibilityState.disabled).toBe(true);
  await screen.unmount();
  // Past the first seconds, Previous starts the song over.
  await show({ progress: 30, queueIndex: 2 });
  expect(button("music.previous").props.accessibilityState.disabled).toBe(
    false,
  );
  expect(button("music.next").props.accessibilityState.disabled).toBe(true);
});

test("the times follow the finger, and the song moves when it lets go", async () => {
  await show();
  await act(async () => {
    mockSlider.onSlidingStart(1);
    mockSlider.onValueChange(100);
  });
  expect(
    screen.getAllByText(/1m 40s|1:40/, { includeHiddenElements: true }).length,
  ).toBeGreaterThan(0);
  expect(mockPlayer.seek).not.toHaveBeenCalled();

  await act(async () => mockSlider.onSlidingComplete(100));
  expect(mockPlayer.seek).toHaveBeenCalledWith(100);
});

const times = (text: RegExp) =>
  screen.queryAllByText(text, { includeHiddenElements: true }).length;
const at = async (change: Record<string, unknown>) => {
  mockPlayer = player(change);
  await screen.rerender(
    <Provider>
      <NowPlayingScreen />
    </Provider>,
  );
};
const letGoAt = (seconds: number) =>
  act(async () => {
    mockSlider.onSlidingStart(1);
    mockSlider.onSlidingComplete(seconds);
  });

test("the line stays where it was let go until the song is there", async () => {
  await show();
  await letGoAt(100);
  expect(times(/^1:40$/)).toBe(1);

  // Casting, the old position comes in a few more times first.
  await at({ progress: 3 });
  expect(times(/^1:40$/)).toBe(1);

  await at({ progress: 101 });
  expect(times(/^1:41$/)).toBe(1);
  await at({ progress: 110 });
  expect(times(/^1:50$/)).toBe(1);
});

test("a seek that never lands gives the line back to the song", async () => {
  jest.useFakeTimers();
  try {
    await show();
    await letGoAt(100);
    await act(async () => {
      jest.advanceTimersByTime(8000);
    });
    expect(times(/^1:40$/)).toBe(0);
    expect(times(/^0:01$/)).toBe(1);
  } finally {
    jest.useRealTimers();
  }
});

test("the next song does not keep the last one's place", async () => {
  await show();
  await letGoAt(100);
  await at({ currentTrack: songs[1], queueIndex: 1, progress: 0 });
  expect(times(/^0:00$/)).toBe(1);
});

test("the queue opens in the cover's place and keeps the controls", async () => {
  await show();
  await fireEvent.press(button("music.queue_with_count"));
  expect(mockQueue.currentIndex).toBe(0);
  expect(button("music.pause")).toBeTruthy();

  (mockQueue.onMoveRow as (from: number, to: number) => void)(2, 1);
  expect(mockPlayer.reorderQueue).toHaveBeenCalledWith([
    songs[0],
    songs[2],
    songs[1],
  ]);
});

test("going to the album leaves the player first", async () => {
  await show();
  (mockSheet.onNavigate as (href: string) => void)("/album");
  expect(mockBack).toHaveBeenCalled();
  expect(mockPush).toHaveBeenCalledWith("/album");
});

test("says so when nothing plays", async () => {
  await show({ currentTrack: null, queue: [] });
  expect(screen.getByText("music.no_track_playing")).toBeTruthy();
});
