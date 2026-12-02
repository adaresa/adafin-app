/**
 * Read's New chapters (M10, design brief §3: Webtoon's schedule adapted): the
 * series with new chapters, grouped by when the newest of them arrived,
 * Today, This week and Earlier, newest first. Pure.
 *
 * The bridge's library lists the new chapters' numbers but not when they
 * came (it keeps the time; `newAt` is the field it would send). Until it
 * does, the time is Komga's `created` date of the newest new chapter, from
 * the series' chapter list.
 */
import type { TFunction } from "i18next";
import type { Chapter } from "@/features/manhwa/api/chapters";
import type { LibrarySeries } from "@/features/manhwa/api/library";

const DAY_MS = 24 * 60 * 60 * 1000;
/** "This week" is the last seven days, today left out. */
const WEEK_DAYS = 7;

export type NewChapterGroupId = "today" | "week" | "earlier";

export interface NewChapterEntry {
  series: LibrarySeries;
  /** When the newest new chapter arrived, ms since the epoch; unknown: absent. */
  newAt?: number;
}

export interface NewChapterGroup {
  id: NewChapterGroupId;
  entries: NewChapterEntry[];
}

const time = (iso: string | undefined): number | undefined => {
  if (!iso) return undefined;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? undefined : parsed;
};

/** Local midnight of the day `now` falls on. */
const startOfDay = (now: number): number => {
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
};

/**
 * When a series' newest new chapter arrived: the library's own `newAt`, else
 * the newest `addedAt` among its new chapters in the chapter list.
 */
export const newChaptersAt = (
  series: LibrarySeries,
  chapters: readonly Chapter[] | undefined,
): number | undefined => {
  const own = time(series.newAt);
  if (own !== undefined) return own;
  if (!chapters || series.newChapters.length === 0) return undefined;
  const fresh = new Set(series.newChapters);
  let newest: number | undefined;
  for (const chapter of chapters) {
    if (!fresh.has(chapter.number)) continue;
    const added = time(chapter.addedAt);
    if (added !== undefined && (newest === undefined || added > newest)) {
      newest = added;
    }
  }
  return newest;
};

/** Which group an arrival time falls in; an unknown time is Earlier. */
export const newChapterGroupOf = (
  at: number | undefined,
  now: number,
): NewChapterGroupId => {
  if (at === undefined) return "earlier";
  const today = startOfDay(now);
  if (at >= today) return "today";
  if (at >= today - (WEEK_DAYS - 1) * DAY_MS) return "week";
  return "earlier";
};

/**
 * The series with new chapters in their groups, each group newest first and
 * the undated last in the library's order; empty groups left out.
 */
export const groupNewChapters = (
  library: readonly LibrarySeries[],
  newAt: (series: LibrarySeries) => number | undefined,
  now: number,
): NewChapterGroup[] => {
  const groups: Record<NewChapterGroupId, NewChapterEntry[]> = {
    today: [],
    week: [],
    earlier: [],
  };
  library.forEach((series) => {
    if (series.newChapters.length === 0) return;
    const at = newAt(series);
    groups[newChapterGroupOf(at, now)].push({
      series,
      ...(at !== undefined ? { newAt: at } : {}),
    });
  });
  const order: NewChapterGroupId[] = ["today", "week", "earlier"];
  return order
    .map((id) => ({
      id,
      // A stable sort: the undated keep the library's order, after the rest.
      entries: [...groups[id]].sort(
        (a, b) => (b.newAt ?? -Infinity) - (a.newAt ?? -Infinity) || 0,
      ),
    }))
    .filter((group) => group.entries.length > 0);
};

/**
 * When the newest chapter arrived, in the group's terms: "2 h ago" today, the
 * weekday this week, the date before that.
 */
export const newChapterTime = (
  t: TFunction,
  at: number | undefined,
  now: number,
  locale?: string,
): string | undefined => {
  if (at === undefined) return undefined;
  const group = newChapterGroupOf(at, now);
  if (group === "today") {
    const minutes = Math.max(0, Math.floor((now - at) / 60_000));
    if (minutes < 60) {
      return minutes < 1
        ? t("adafin.read.just_now")
        : t("adafin.read.minutes_ago", { count: minutes });
    }
    return t("adafin.read.hours_ago", { count: Math.floor(minutes / 60) });
  }
  const date = new Date(at);
  return group === "week"
    ? date.toLocaleDateString(locale, { weekday: "long" })
    : date.toLocaleDateString(locale, { month: "short", day: "numeric" });
};
