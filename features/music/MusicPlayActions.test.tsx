import { fireEvent, render, screen } from "@testing-library/react-native";
import { audioStorageEvents, downloadTrack } from "@/providers/AudioStorage";
import { MusicPlayActions } from "./MusicPlayActions";

const mockStream = jest.fn();
jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);
jest.mock("@/providers/AudioStorage", () => ({
  audioStorageEvents: jest.requireActual("@/providers/AudioStorage/events")
    .audioStorageEvents,
  downloadTrack: jest.fn(async () => undefined),
}));
jest.mock("@/providers/JellyfinProvider", () =>
  jest
    .requireActual("@/test-utils/jellyfinProvider")
    .makeJellyfinAtomsModule({ basePath: "" }, { Id: "user-1" }),
);
jest.mock("@/providers/MusicPlayerProvider", () => ({
  useMusicPlayer: () => ({ playQueue: jest.fn() }),
}));
jest.mock("@/utils/jellyfin/audio/getAudioStreamUrl", () => ({
  getAudioStreamUrl: (_api: unknown, _user: string, id: string) =>
    mockStream(id),
}));
jest.mock("./useTrackStorage", () => ({ useTracksStorage: () => "none" }));

// A playlist, so what is left of it still downloads.
test("an album removed in Downloads does not go on downloading", async () => {
  mockStream.mockImplementation(async (id: string) => {
    if (id === "a2") audioStorageEvents.emit("removed", { titleId: "album-a" });
    return { url: `https://jellyfin.example/${id}` };
  });
  await render(
    <MusicPlayActions
      tracks={[
        { Id: "a1", AlbumId: "album-a" },
        { Id: "a2", AlbumId: "album-a" },
        { Id: "a3", AlbumId: "album-a" },
        { Id: "b1", AlbumId: "album-b" },
      ]}
      isDownloaded={() => false}
    />,
  );

  await fireEvent.press(screen.getByLabelText("music.download_all"));

  expect(jest.mocked(downloadTrack).mock.calls.map(([id]) => id)).toEqual([
    "a1",
    "b1",
  ]);
  expect(audioStorageEvents.listenerCount("removed")).toBe(0);
});
