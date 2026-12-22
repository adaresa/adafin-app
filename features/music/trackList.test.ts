import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { TFunction } from "i18next";
import { makeApi } from "@/test-utils/jellyfinApi";
import { albumRows, mosaicCovers, totalRuntime } from "./trackList";

const track = (Id: string, extra: Partial<BaseItemDto> = {}): BaseItemDto => ({
  Id,
  Name: Id,
  ...extra,
});

describe("an album's rows", () => {
  test("one disc has no heading, and keeps the tracks' own numbers", () => {
    const rows = albumRows([
      track("a", { ParentIndexNumber: 1, IndexNumber: 2 }),
      track("b", { ParentIndexNumber: 1, IndexNumber: 5 }),
    ]);
    expect(rows).toEqual([
      expect.objectContaining({ type: "track", number: 2 }),
      expect.objectContaining({ type: "track", number: 5 }),
    ]);
  });

  test("two discs are told apart, each counting from one", () => {
    const rows = albumRows([
      track("a", { ParentIndexNumber: 1, IndexNumber: 1 }),
      track("b", { ParentIndexNumber: 2, IndexNumber: 1 }),
    ]);
    expect(rows.map((row) => row.key)).toEqual(["disc-1", "a", "disc-2", "b"]);
  });

  test("tracks without numbers count in list order", () => {
    const rows = albumRows([track("a"), track("b")]);
    expect(rows).toEqual([
      expect.objectContaining({ number: 1 }),
      expect.objectContaining({ number: 2 }),
    ]);
  });
});

test("a playlist's covers are its first four different albums", () => {
  const withAlbum = (id: string, album: string) =>
    track(id, { AlbumId: album, AlbumPrimaryImageTag: `tag-${album}` });
  const covers = mosaicCovers(
    makeApi(),
    [
      withAlbum("1", "a"),
      withAlbum("2", "a"),
      track("3"),
      withAlbum("4", "b"),
      withAlbum("5", "c"),
      withAlbum("6", "d"),
      withAlbum("7", "e"),
    ],
    60,
  );
  expect(covers).toHaveLength(4);
  expect(covers[3]).toContain("/Items/d/");
});

const t = ((key: string, values?: { minutes?: number }) =>
  `${key} ${values?.minutes}`) as unknown as TFunction;

test("no length is claimed when no track has one", () => {
  expect(totalRuntime(t, [track("a")])).toBe("");
  expect(totalRuntime(t, [track("a", { RunTimeTicks: 1_200_000_000 })])).toBe(
    "adafin.media.runtime_minutes 2",
  );
});
