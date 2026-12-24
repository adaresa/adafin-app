import type { TFunction } from "i18next";
import { newChapterTime } from "../newChapters";

/** From here a date without its year could be read as this year's. */
const NEEDS_YEAR_MS = 300 * 24 * 60 * 60 * 1000;

/** When a chapter arrived, with the year once that says something. */
export const chapterDate = (
  t: TFunction,
  addedAt: string | undefined,
  now: number,
  locale?: string,
): string | undefined => {
  const at = addedAt ? Date.parse(addedAt) : Number.NaN;
  if (Number.isNaN(at)) return undefined;
  return now - at < NEEDS_YEAR_MS
    ? newChapterTime(t, at, now, locale)
    : new Date(at).toLocaleDateString(locale, {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
};

/** Whether the chapters arrived on more than one day. */
export const datesDiffer = (
  chapters: readonly { addedAt?: string }[],
): boolean =>
  new Set(
    chapters.flatMap(({ addedAt }) =>
      addedAt ? [new Date(addedAt).toDateString()] : [],
    ),
  ).size > 1;
