import { renderHook, waitFor } from "@testing-library/react-native";
import { AUDIO_STORAGE_INDEX_KEY } from "@/constants/Music";
import { keptSongs } from "@/providers/AudioStorage";
import { keptCoverUri } from "@/providers/AudioStorage/covers";
import { fakeFiles } from "@/test-utils/fileSystem";
import { storage } from "@/utils/mmkv";
import { useSongUpkeep } from "./songs";

let mockServerConnected = false;
const mockGetItems = jest.fn();
jest.mock("@/hooks/useNetworkStatus", () => ({
  useNetworkStatus: () => ({
    isConnected: true,
    serverConnected: mockServerConnected,
  }),
}));
jest.mock(
  "@/utils/atoms/api",
  () => jest.requireActual("@/test-utils/jellyfinProvider").apiAtomsModule,
);
jest.mock("@jellyfin/sdk/lib/utils/api", () => ({
  getLibraryApi: () => ({ getItems: mockGetItems }),
}));
jest.mock("@/modules", () => ({ BackgroundDownloader: {} }));

const COVERS = "file:///documents/streamyfin-audio-covers";

// As an app before this one left it: files, and nothing to say what they are.
test("songs downloaded earlier get their names and cover once the server answers", async () => {
  storage.set(
    AUDIO_STORAGE_INDEX_KEY,
    JSON.stringify({
      tracks: {
        "song-1": {
          itemId: "song-1",
          localPath: "/documents/streamyfin-audio/song-1.flac",
          size: 1,
          storedAt: 1,
          permanent: true,
        },
      },
    }),
  );
  // The cover of an album deleted since.
  fakeFiles.add(COVERS, `${COVERS}/gone.jpg`);
  mockGetItems.mockResolvedValue({
    data: {
      Items: [
        {
          Id: "song-1",
          Name: "Aurora",
          AlbumId: "album-1",
          AlbumPrimaryImageTag: "tag",
        },
      ],
    },
  });

  const { rerender } = await renderHook(() => useSongUpkeep());
  expect(mockGetItems).not.toHaveBeenCalled();
  expect(fakeFiles.deleted()).toEqual([`${COVERS}/gone.jpg`]);

  mockServerConnected = true;
  await rerender(undefined);

  await waitFor(() =>
    expect(keptCoverUri("album-1")).toBe(`${COVERS}/album-1.jpg`),
  );
  expect(keptSongs()[0].item?.Name).toBe("Aurora");
  expect(mockGetItems).toHaveBeenCalledTimes(1);
  expect(fakeFiles.downloads()).toHaveLength(1);
});
