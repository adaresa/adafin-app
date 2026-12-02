import type { TFunction } from "i18next";
import type { Chapter } from "@/features/manhwa/api/chapters";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import {
  groupNewChapters,
  newChapterGroupOf,
  newChaptersAt,
  newChapterTime,
} from "./newChapters";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
// Late afternoon, local time, so "today" has hours before it.
const NOW = new Date(2026, 11, 2, 17, 0, 0).getTime();
const MIDNIGHT = new Date(2026, 11, 2, 0, 0, 0).getTime();

const series = (
  id: string,
  extra: Partial<LibrarySeries> = {},
): LibrarySeries => ({
  id,
  title: `Manhwa ${id}`,
  author: "",
  status: "",
  genres: [],
  description: "",
  chapters: 60,
  read: 51,
  newChapters: ["53", "54"],
  resume: null,
  progressUnavailable: false,
  ...extra,
});

const chapter = (number: string, addedAt?: number): Chapter => ({
  id: `book-${number}`,
  number,
  numberSort: Number(number),
  pagesCount: 20,
  ...(addedAt !== undefined
    ? { addedAt: new Date(addedAt).toISOString() }
    : {}),
});

describe("newChapterGroupOf", () => {
  test("today runs from local midnight", () => {
    expect(newChapterGroupOf(MIDNIGHT, NOW)).toBe("today");
    expect(newChapterGroupOf(MIDNIGHT - 1, NOW)).toBe("week");
  });

  test("this week is the six days before today", () => {
    expect(newChapterGroupOf(MIDNIGHT - 6 * DAY, NOW)).toBe("week");
    expect(newChapterGroupOf(MIDNIGHT - 6 * DAY - 1, NOW)).toBe("earlier");
  });

  test("an unknown time is earlier", () => {
    expect(newChapterGroupOf(undefined, NOW)).toBe("earlier");
  });
});

describe("newChaptersAt", () => {
  test("the library's own time comes first", () => {
    const at = new Date(NOW - HOUR).toISOString();
    expect(
      newChaptersAt(series("a", { newAt: at }), [chapter("54", NOW)]),
    ).toBe(NOW - HOUR);
  });

  test("else the newest new chapter's date in the chapter list", () => {
    expect(
      newChaptersAt(series("a"), [
        chapter("52", NOW),
        chapter("53", NOW - 3 * HOUR),
        chapter("54", NOW - 2 * HOUR),
      ]),
    ).toBe(NOW - 2 * HOUR);
  });

  test("unknown without either", () => {
    expect(newChaptersAt(series("a"), undefined)).toBeUndefined();
    expect(newChaptersAt(series("a"), [chapter("54")])).toBeUndefined();
  });
});

describe("groupNewChapters", () => {
  test("groups by the newest arrival, newest first, empty groups left out", () => {
    const times: Record<string, number | undefined> = {
      a: NOW - 2 * HOUR,
      b: NOW - 1 * HOUR,
      c: MIDNIGHT - 2 * DAY,
      d: undefined,
    };
    const library = [
      series("a"),
      series("b"),
      series("c"),
      series("d"),
      series("e", { newChapters: [] }),
    ];
    const groups = groupNewChapters(library, (s) => times[s.id], NOW);
    expect(
      groups.map((group) => [
        group.id,
        group.entries.map((entry) => entry.series.id),
      ]),
    ).toEqual([
      ["today", ["b", "a"]],
      ["week", ["c"]],
      ["earlier", ["d"]],
    ]);
  });

  test("the undated keep the library's order after the dated", () => {
    const groups = groupNewChapters(
      [series("x"), series("old"), series("y")],
      (s) => (s.id === "old" ? MIDNIGHT - 30 * DAY : undefined),
      NOW,
    );
    expect(groups[0].entries.map((entry) => entry.series.id)).toEqual([
      "old",
      "x",
      "y",
    ]);
  });

  test("nothing new, no groups", () => {
    expect(
      groupNewChapters([series("a", { newChapters: [] })], () => NOW, NOW),
    ).toEqual([]);
  });
});

describe("newChapterTime", () => {
  const t = ((key: string, options?: { count?: number }) =>
    options?.count !== undefined
      ? `${key}:${options.count}`
      : key) as unknown as TFunction;

  test("today in minutes or hours", () => {
    expect(newChapterTime(t, NOW - 20_000, NOW)).toBe("adafin.read.just_now");
    expect(newChapterTime(t, NOW - 5 * 60_000, NOW)).toBe(
      "adafin.read.minutes_ago:5",
    );
    expect(newChapterTime(t, NOW - 3 * HOUR - 1, NOW)).toBe(
      "adafin.read.hours_ago:3",
    );
  });

  test("a weekday this week, a date before", () => {
    const tuesday = new Date(2026, 11, 1, 9).getTime();
    expect(newChapterTime(t, tuesday, NOW, "en-US")).toBe("Tuesday");
    expect(
      newChapterTime(t, new Date(2026, 10, 3).getTime(), NOW, "en-US"),
    ).toBe("Nov 3");
  });

  test("nothing for an unknown time", () => {
    expect(newChapterTime(t, undefined, NOW)).toBeUndefined();
  });
});
