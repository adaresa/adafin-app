import { DOCUMENTS, fakeFiles } from "@/test-utils/fileSystem";
import { makeApi } from "@/test-utils/jellyfinApi";
import { musicCover } from "./musicCover";

const SONG = { Id: "s", AlbumId: "album-1", AlbumPrimaryImageTag: "tag" };

test("a downloaded album's own cover wins over the server's, which may be out of reach", () => {
  expect(musicCover(makeApi(), SONG, 40)).toContain("/Items/album-1/Images");

  const kept = `${DOCUMENTS}/streamyfin-audio-covers/album-1.jpg`;
  fakeFiles.add(kept);
  expect(musicCover(makeApi(), SONG, 40)).toBe(kept);
  expect(musicCover(null, null, 40)).toBeNull();
});
