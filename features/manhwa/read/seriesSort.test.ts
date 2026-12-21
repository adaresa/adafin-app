import type { LibrarySeries } from "@/features/manhwa/api/library";
import { readSort, sortSeries } from "./seriesSort";

const series = (title: string, lastReadAt?: string): LibrarySeries => ({
  id: title,
  title,
  author: "",
  status: "",
  genres: [],
  description: "",
  chapters: 10,
  read: 0,
  newChapters: [],
  ...(lastReadAt ? { lastReadAt } : {}),
  resume: null,
  progressUnavailable: false,
});

const library = [
  series("Bloom"),
  series("Atlas", "2026-11-30T10:00:00Z"),
  series("Ledger", "2026-12-01T10:00:00Z"),
  series("Anchor"),
];

test("last read puts the newest read first and the unread after, A to Z", () => {
  expect(sortSeries(library, "lastRead").map((s) => s.title)).toEqual([
    "Ledger",
    "Atlas",
    "Anchor",
    "Bloom",
  ]);
});

test("newest chapter puts the latest arrival first, read or not", () => {
  const added = [
    { ...library[0], addedAt: "2026-12-02T10:00:00Z" },
    { ...library[1], addedAt: "2026-12-01T10:00:00Z" },
    library[2],
    { ...library[3], addedAt: "2026-12-03T10:00:00Z" },
  ];
  expect(sortSeries(added, "newest").map((s) => s.title)).toEqual([
    "Anchor",
    "Bloom",
    "Atlas",
    "Ledger",
  ]);
});

test("title is A to Z", () => {
  expect(sortSeries(library, "title").map((s) => s.title)).toEqual([
    "Anchor",
    "Atlas",
    "Bloom",
    "Ledger",
  ]);
});

test("the saved order is read back, last read by default", () => {
  expect(readSort({ getString: () => "title" })).toBe("title");
  expect(readSort({ getString: () => "newest" })).toBe("newest");
  expect(readSort({ getString: () => undefined })).toBe("lastRead");
  expect(readSort({ getString: () => "nonsense" })).toBe("lastRead");
});
