import {
  chapterUnits,
  episodeUnits,
  planSmartDownloads,
  type SmartUnit,
} from "./smart";

const unit = (id: string, flags: Partial<SmartUnit> = {}): SmartUnit => ({
  id,
  finished: false,
  downloaded: false,
  pending: false,
  ...flags,
});

describe("smart downloads", () => {
  test("finishing a downloaded episode removes it and fetches the next ones", () => {
    const plan = planSmartDownloads(
      [
        unit("E1", { finished: true, downloaded: true }),
        unit("E2", { downloaded: true }),
        unit("E3"),
        unit("E4"),
      ],
      2,
    );
    expect(plan).toEqual({ remove: ["E1"], download: ["E3"] });
  });

  test("keeps N after the furthest finished unit, not after the first", () => {
    const plan = planSmartDownloads(
      [
        unit("C1", { finished: true, downloaded: true }),
        unit("C2", { finished: true }),
        unit("C3", { finished: true, downloaded: true }),
        unit("C4"),
        unit("C5"),
        unit("C6"),
        unit("C7"),
        unit("C8"),
        unit("C9"),
      ],
      5,
    );
    expect(plan.remove).toEqual(["C1", "C3"]);
    expect(plan.download).toEqual(["C4", "C5", "C6", "C7", "C8"]);
  });

  test("does nothing until a downloaded unit is finished", () => {
    // Downloads all unwatched, or a title watched but never downloaded.
    expect(
      planSmartDownloads([unit("E1", { downloaded: true }), unit("E2")], 2),
    ).toEqual({ remove: [], download: [] });
    expect(
      planSmartDownloads([unit("E1", { finished: true }), unit("E2")], 2),
    ).toEqual({ remove: [], download: [] });
  });

  test("leaves what is downloaded or already queued, and stops at the end of the title", () => {
    const plan = planSmartDownloads(
      [
        unit("E1", { finished: true, downloaded: true }),
        unit("E2", { pending: true }),
        unit("E3", { downloaded: true }),
      ],
      5,
    );
    expect(plan).toEqual({ remove: ["E1"], download: [] });
  });

  test("a skipped earlier unit is not fetched again", () => {
    const plan = planSmartDownloads(
      [
        unit("E1"),
        unit("E2", { finished: true, downloaded: true }),
        unit("E3"),
      ],
      2,
    );
    expect(plan.download).toEqual(["E3"]);
  });

  test("episodes order by season and number, without specials; watched here counts", () => {
    const units = episodeUnits(
      [
        { Id: "S2E1", ParentIndexNumber: 2, IndexNumber: 1 },
        { Id: "S1E2", ParentIndexNumber: 1, IndexNumber: 2 },
        { Id: "SP", ParentIndexNumber: 0, IndexNumber: 1 },
        {
          Id: "S1E1",
          ParentIndexNumber: 1,
          IndexNumber: 1,
          UserData: { Played: false },
        },
      ],
      (id) => (id === "S1E1" ? { played: true } : undefined),
      (id) => id === "S2E1",
    );
    expect(units).toEqual([
      { id: "S1E1", finished: true, downloaded: true, pending: false },
      { id: "S1E2", finished: false, downloaded: false, pending: false },
      { id: "S2E1", finished: false, downloaded: false, pending: true },
    ]);
  });

  test("chapters order by number; a read queued on this device counts", () => {
    const units = chapterUnits(
      [
        { id: "B2", numberSort: 2 },
        { id: "B1", numberSort: 1, progress: { completed: false } },
      ],
      (bookId) =>
        bookId === "B1"
          ? { read: true, downloaded: true, pending: false }
          : undefined,
    );
    expect(units).toEqual([
      { id: "B1", finished: true, downloaded: true, pending: false },
      { id: "B2", finished: false, downloaded: false, pending: false },
    ]);
  });
});
