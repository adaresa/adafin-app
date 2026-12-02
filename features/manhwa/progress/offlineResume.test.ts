import type { Chapter } from "@/features/manhwa/api/chapters";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import type { KnownPlace } from "./knownPlaces";
import { offlineResume } from "./offlineResume";

const T = Date.parse("2026-12-01T20:00:00Z");
const MIN = 60_000;
const iso = (at: number) => new Date(at).toISOString();

/** The series as `offlineSeries` builds it: no resume target, no date. */
const series = (): LibrarySeries => ({
  id: "S1",
  title: "Tidebound",
  author: "",
  status: "",
  genres: [],
  description: "",
  chapters: 3,
  read: 0,
  newChapters: [],
  resume: null,
  progressUnavailable: false,
});

const chapter = (number: number, extra: Partial<Chapter> = {}): Chapter => ({
  id: `B${number}`,
  number: String(number),
  numberSort: number,
  pagesCount: 40,
  ...extra,
});

const place = (extra: Partial<KnownPlace> = {}): KnownPlace => ({
  serverKey: "https://media.example.com",
  userId: "user-1",
  seriesId: "S1",
  bookId: "B52",
  number: "52",
  page: 13,
  pages: 40,
  at: T,
  ...extra,
});

describe("offlineResume", () => {
  test("nothing read: unchanged, so the page says Start reading", () => {
    const downloaded = [chapter(52), chapter(53)];
    expect(offlineResume(series(), downloaded, undefined)).toEqual(series());
  });

  test("resumes the device's place in a downloaded chapter, at its page", () => {
    const result = offlineResume(
      series(),
      [chapter(51), chapter(52), chapter(53)],
      place(),
    );
    expect(result.resume).toEqual({
      bookId: "B52",
      number: "52",
      page: 13,
      pages: 40,
    });
    expect(result.lastReadAt).toBe(iso(T));
  });

  test("a finished chapter moves on to the next downloaded one", () => {
    const result = offlineResume(
      series(),
      [chapter(52), chapter(53)],
      place({ page: 40 }),
    );
    expect(result.resume).toEqual({
      bookId: "B53",
      number: "53",
      page: 1,
      pages: 40,
    });
  });

  test("the next one keeps its own page when it was started", () => {
    const result = offlineResume(
      series(),
      [
        chapter(52),
        chapter(53, {
          progress: { page: 7, completed: false, readDate: iso(T - 60 * MIN) },
        }),
      ],
      place({ page: 40 }),
    );
    expect(result.resume?.bookId).toBe("B53");
    expect(result.resume?.page).toBe(7);
  });

  test("a finished chapter deleted after reading still moves on", () => {
    // Chapter 52 is gone from the device; its number orders it.
    const result = offlineResume(series(), [chapter(53)], place({ page: 40 }));
    expect(result.resume?.bookId).toBe("B53");
  });

  test("with nothing downloaded after it, the finished chapter stays the target", () => {
    const result = offlineResume(
      series(),
      [chapter(51), chapter(52)],
      place({ page: 40 }),
    );
    expect(result.resume).toEqual({
      bookId: "B52",
      number: "52",
      page: 40,
      pages: 40,
    });
  });

  test("uses the server's progress the downloads carried when newer", () => {
    const result = offlineResume(
      series(),
      [
        chapter(52),
        chapter(53, {
          progress: { page: 21, completed: false, readDate: iso(T + MIN) },
        }),
      ],
      place(),
    );
    expect(result.resume).toMatchObject({ bookId: "B53", page: 21 });
    expect(result.lastReadAt).toBe(iso(T + MIN));
  });

  test("a tie goes to the device's place", () => {
    const result = offlineResume(
      series(),
      [
        chapter(52, {
          progress: { page: 5, completed: false, readDate: iso(T) },
        }),
      ],
      place(),
    );
    expect(result.resume?.page).toBe(13);
  });

  test("a read in progress of a chapter not on the device is skipped", () => {
    const result = offlineResume(
      series(),
      [
        chapter(50, {
          progress: { page: 9, completed: false, readDate: iso(T - MIN) },
        }),
      ],
      place({ bookId: "B60", number: "60" }),
    );
    expect(result.resume).toMatchObject({ bookId: "B50", page: 9 });
  });

  test("reads without a date are not places", () => {
    const result = offlineResume(
      series(),
      [chapter(52, { progress: { page: 9, completed: false } })],
      undefined,
    );
    expect(result.resume).toBeNull();
  });
});
