import type { ManhwaRequest } from "@/features/manhwa/requests/api";
import type { MediaRequest } from "@/features/seerr/types";
import { scopeShows } from "./model";
import {
  mergeRequests,
  requestDate,
  requestKinds,
  requestsInScope,
} from "./myRequests";

const film = (id: number, createdAt?: string, type = "movie") =>
  ({ id, createdAt, type }) as MediaRequest;
const series = (id: number, isoDate: string): ManhwaRequest => ({
  id,
  title: `Series ${id}`,
  status: "queued",
  requestedAt: Date.parse(isoDate) / 1000,
  mine: true,
});

const keys = (entries: { key: string }[]) => entries.map((entry) => entry.key);

describe("mergeRequests", () => {
  test("lists films, shows and manhwa together, newest first", () => {
    const merged = mergeRequests(
      [film(1, "2026-12-05T10:00:00Z"), film(2, "2026-12-01T10:00:00Z")],
      [series(7, "2026-12-03T10:00:00Z"), series(8, "2026-12-06T10:00:00Z")],
      true,
    );
    expect(keys(merged)).toEqual([
      "manhwa:8",
      "seerr:1",
      "manhwa:7",
      "seerr:2",
    ]);
  });

  test("holds back manhwa older than Seerr's loaded pages until the last one is in", () => {
    const seerr = [film(1, "2026-12-05T10:00:00Z")];
    const manhwa = [
      series(7, "2026-12-06T10:00:00Z"),
      series(8, "2026-11-20T10:00:00Z"),
    ];
    expect(keys(mergeRequests(seerr, manhwa, false))).toEqual([
      "manhwa:7",
      "seerr:1",
    ]);
    expect(keys(mergeRequests(seerr, manhwa, true))).toEqual([
      "manhwa:7",
      "seerr:1",
      "manhwa:8",
    ]);
  });

  test("a manhwa-only list shows every request", () => {
    expect(
      keys(mergeRequests([], [series(7, "2026-12-06T10:00:00Z")], true)),
    ).toEqual(["manhwa:7"]);
  });

  test("a request without a date goes last instead of breaking the order", () => {
    const merged = mergeRequests(
      [film(1), film(2, "2026-12-05T10:00:00Z")],
      [],
      true,
    );
    expect(keys(merged)).toEqual(["seerr:2", "seerr:1"]);
  });
});

describe("requestKinds", () => {
  test("names what the list stands for", () => {
    expect(requestKinds({ seerr: true, manhwa: true })).toBe("both");
    expect(requestKinds({ seerr: true, manhwa: false })).toBe("seerr");
    expect(requestKinds({ seerr: false, manhwa: true })).toBe("manhwa");
    expect(requestKinds({ seerr: false, manhwa: false })).toBeUndefined();
  });
});

describe("requestDate", () => {
  const now = Date.parse("2026-12-06T12:00:00Z");

  test("a date this year leaves the year out, an older one keeps it", () => {
    const thisYear = requestDate(
      Date.parse("2026-12-05T12:00:00Z"),
      now,
      "en-US",
    );
    const lastYear = requestDate(
      Date.parse("2025-12-05T12:00:00Z"),
      now,
      "en-US",
    );
    expect(thisYear).toBe("Dec 5");
    expect(lastYear).toBe("Dec 5, 2025");
  });

  test("no date when the server sent none", () => {
    expect(requestDate(0, now, "en-US")).toBeUndefined();
  });
});

describe("requestsInScope", () => {
  const merged = mergeRequests(
    [film(1, "2026-12-05T10:00:00Z")],
    [series(7, "2026-12-06T10:00:00Z")],
    true,
  );

  const withShow = mergeRequests(
    [film(1, "2026-12-05T10:00:00Z"), film(2, "2026-12-04T10:00:00Z", "tv")],
    [series(7, "2026-12-06T10:00:00Z")],
    true,
  );

  test("Movies keeps films, Shows keeps shows, Manhwa keeps manhwa", () => {
    expect(keys(requestsInScope(withShow, scopeShows("movies")))).toEqual([
      "seerr:1",
    ]);
    expect(keys(requestsInScope(withShow, scopeShows("shows")))).toEqual([
      "seerr:2",
    ]);
    expect(keys(requestsInScope(withShow, scopeShows("manhwa")))).toEqual([
      "manhwa:7",
    ]);
  });

  test("All keeps every request", () => {
    expect(keys(requestsInScope(merged, scopeShows("all")))).toEqual([
      "manhwa:7",
      "seerr:1",
    ]);
  });
});
