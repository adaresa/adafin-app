import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Provider } from "jotai";
import { MusicTrackItem } from "@/features/music/MusicTrackItem";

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
const mockPlay = jest.fn();
let mockCurrent: BaseItemDto | null = null;
const mockDownloaded = new Set<string>();
const mockListeners = new Map<string, (event: { itemId: string }) => void>();
jest.mock("@/providers/MusicPlayerProvider", () => ({
  useMusicPlayer: () => ({
    playTrack: mockPlay,
    currentTrack: mockCurrent,
    isPlaying: false,
    loadingTrackId: null,
  }),
}));
jest.mock(
  "@/hooks/useNetworkStatus",
  () => jest.requireActual("@/test-utils/appProviders").networkStatusModule,
);
jest.mock("@/providers/AudioStorage", () => ({
  getLocalPath: () => null,
  isCached: () => false,
  isPermanentDownloading: () => false,
  isPermanentlyDownloaded: (id: string) => mockDownloaded.has(id),
  audioStorageEvents: {
    on: (name: string, listener: (event: { itemId: string }) => void) =>
      mockListeners.set(name, listener),
    off: () => {},
  },
}));

const renderTrack = (track: BaseItemDto) =>
  render(
    <Provider>
      <MusicTrackItem track={track} />
    </Provider>,
  );

const imageUris = () =>
  screen
    // The cover is decoration to a screen reader.
    .queryAllByTestId(/^image /, { includeHiddenElements: true })
    .map((node) => node.props.testID.replace("image ", ""));

test("shows the album's image when the track carries its tag", async () => {
  await renderTrack({
    Id: "track-1",
    Name: "Song",
    AlbumId: "album-1",
    AlbumPrimaryImageTag: "tag-a",
  });

  const [uri] = imageUris();
  expect(uri).toContain("/Items/album-1/Images/Primary");
  expect(uri).toContain("tag=tag-a");
});

// A placeholder beats a 404: the old URL was built without any tag.
test("shows the placeholder when the track has no image at all", async () => {
  await renderTrack({ Id: "track-2", Name: "Song", AlbumId: "album-1" });

  expect(imageUris()).toEqual([]);
});

test("plays from its list, and opens its options without playing", async () => {
  const track = { Id: "track-3", Name: "Song", Artists: ["Someone"] };
  const queue = [track, { Id: "track-4" }];
  const onOptions = jest.fn();
  await render(
    <Provider>
      <MusicTrackItem track={track} queue={queue} onOptionsPress={onOptions} />
    </Provider>,
  );

  await fireEvent.press(screen.getByLabelText("music.options_for"));
  expect(onOptions).toHaveBeenCalledWith(track);
  expect(mockPlay).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByLabelText("Song, Someone"));
  expect(mockPlay).toHaveBeenCalledWith(track, queue);
});

// The mark stayed after "Delete download", until the list was opened again.
test("its downloaded mark follows a download that is deleted", async () => {
  mockDownloaded.add("track-5");
  await renderTrack({ Id: "track-5", Name: "Song" });
  const downloaded = "Song, music.track_options.downloaded";
  expect(screen.getByLabelText(downloaded)).toBeTruthy();

  mockDownloaded.delete("track-5");
  await act(async () => mockListeners.get("change")?.({ itemId: "track-5" }));
  expect(screen.queryByLabelText(downloaded)).toBeNull();
});

test("says which song is playing", async () => {
  mockCurrent = { Id: "track-6" };
  await renderTrack({ Id: "track-6", Name: "Song" });
  expect(screen.getByRole("button", { selected: true })).toBeTruthy();
  mockCurrent = null;
});
