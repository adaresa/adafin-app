import { File } from "expo-file-system";
import { CACHE, DOCUMENTS, fakeFiles } from "@/test-utils/fileSystem";
import { keepCover, keptCoverUri, pruneCovers } from "./covers";

const COVERS = `${DOCUMENTS}/streamyfin-audio-covers`;
const keep = (titleId: string) =>
  keepCover(titleId, "song-1", "https://jellyfin.example/cover", undefined);

afterEach(() => jest.restoreAllMocks());

// Android writes as it downloads, so a dropped connection leaves half a file.
test("half a cover is never kept, and the next try gets it whole", async () => {
  const download = jest
    .spyOn(File, "downloadFileAsync")
    .mockImplementationOnce(async (_url, to) => {
      fakeFiles.add((to as File).uri);
      throw new Error("The connection dropped");
    });
  await keep("lights");
  expect(download).toHaveBeenCalledTimes(1);
  expect(keptCoverUri("lights")).toBeUndefined();
  expect(fakeFiles.remaining()).not.toContain(`${COVERS}/lights.jpg`);

  await keep("lights");
  expect(keptCoverUri("lights")).toBe(`${COVERS}/lights.jpg`);
  expect(fakeFiles.remaining()).not.toContain(`${CACHE}/cover-lights.jpg`);
});

test("a cover asked for twice at once is fetched once, and pruning leaves it be", async () => {
  const before = fakeFiles.downloads().length;
  const both = Promise.all([keep("demos"), keep("demos")]);
  pruneCovers(new Set(["demos"]));
  await both;

  expect(fakeFiles.downloads()).toHaveLength(before + 1);
  expect(keptCoverUri("demos")).toBe(`${COVERS}/demos.jpg`);

  pruneCovers(new Set());
  expect(keptCoverUri("demos")).toBeUndefined();
});
