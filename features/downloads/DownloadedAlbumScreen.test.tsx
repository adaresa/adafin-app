import { fireEvent, render, screen } from "@testing-library/react-native";
import type { KeptSong } from "@/providers/AudioStorage/types";
import { DownloadedAlbumScreen } from "./DownloadedAlbumScreen";

let mockKept: KeptSong[] = [];
const mockPlayQueue = jest.fn();
const mockLeave = jest.fn();

jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);
jest.mock("./songs", () => ({ useKeptSongs: () => mockKept }));
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ titleId: "lights" }),
}));
jest.mock("@/hooks/useLeaveWhenGone", () => ({
  useLeaveWhenGone: (gone: boolean) => mockLeave(gone),
}));
jest.mock("@/utils/atoms/api", () => ({
  apiAtom: jest.requireActual("jotai").atom(null),
}));
jest.mock("@/providers/JellyfinProvider", () =>
  jest.requireActual("@/test-utils/jellyfinProvider").makeJellyfinAtomsModule(),
);
jest.mock("@/providers/AudioStorage/covers", () => ({
  keptCoverUri: () => "file:///covers/lights.jpg",
}));
jest.mock("@/providers/AudioStorage", () => ({}));
jest.mock("@/providers/MusicPlayerProvider", () => ({
  useMusicPlayer: () => ({ currentTrack: null, playQueue: mockPlayQueue }),
}));
jest.mock("@/features/music/useMusicHeader", () => ({
  useMusicHeader: () => ({}),
}));
jest.mock("@/features/music/useTrackSheets", () => ({
  useTrackSheets: () => ({ renderSheets: () => null }),
}));
jest.mock("@/features/music/MusicTrackItem", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    MusicTrackItem: ({ track }: { track: { Name: string } }) => (
      <Text>{track.Name}</Text>
    ),
  };
});
jest.mock("@shopify/flash-list", () => ({
  FlashList: jest.requireActual("react-native").FlatList,
}));

const song = (number: number, albumId = "lights"): KeptSong => ({
  itemId: `song-${number}`,
  size: 1,
  downloading: false,
  item: {
    Id: `song-${number}`,
    Name: `Song ${number}`,
    IndexNumber: number,
    AlbumId: albumId,
    Album: "Northern Lights",
  },
});

// With no server at all: every name comes from what was kept with the songs.
test("lists and plays only the album's downloaded songs, in order", async () => {
  mockKept = [song(3), song(9, "another"), song(1)];
  await render(<DownloadedAlbumScreen />);

  expect(screen.getByText("Northern Lights")).toBeTruthy();
  expect(screen.getAllByText(/^Song/).map((node) => node.children[0])).toEqual([
    "Song 1",
    "Song 3",
  ]);
  expect(mockLeave).toHaveBeenLastCalledWith(false);

  await fireEvent.press(screen.getByText("music.play"));
  expect(mockPlayQueue).toHaveBeenCalledWith(
    [
      expect.objectContaining({ Id: "song-1" }),
      expect.objectContaining({ Id: "song-3" }),
    ],
    0,
  );
});

test("leaves once its last song is deleted", async () => {
  mockKept = [];
  await render(<DownloadedAlbumScreen />);
  expect(mockLeave).toHaveBeenLastCalledWith(true);
});
