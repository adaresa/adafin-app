import { DOCUMENTS, fakeFiles } from "@/test-utils/fileSystem";
import { makeApi } from "@/test-utils/jellyfinApi";
import { musicCover } from "./musicCover";

const SONG = { Id: "s", AlbumId: "album-1", AlbumPrimaryImageTag: "tag" };

test("a downloaded album's own cover wins over the server's, which may be out of reach", () => {
  const directory = `${DOCUMENTS}/streamyfin-audio-covers`;
  const kept = `${directory}/album-1.jpg`;
  fakeFiles.add(directory, kept);
  expect(musicCover(makeApi(), { ...SONG, AlbumId: "album-2" }, 40)).toContain(
    "/Items/album-2/Images",
  );
  expect(musicCover(makeApi(), SONG, 40)).toBe(kept);
  expect(musicCover(null, null, 40)).toBeNull();
});
