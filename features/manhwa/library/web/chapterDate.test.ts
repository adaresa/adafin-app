import type { TFunction } from "i18next";
import { chapterDate, datesDiffer } from "./chapterDate";

const t = ((key: string) => key) as unknown as TFunction;
const now = new Date(2026, 5, 20, 12).getTime();
const dateOf = (at: Date) => chapterDate(t, at.toISOString(), now, "en-US");

test("a date names its year only when it is long ago", () => {
  expect(dateOf(new Date(2026, 2, 3, 12))).toBe("Mar 3");
  expect(dateOf(new Date(2025, 2, 3, 12))).toBe("Mar 3, 2025");
});

test("a chapter without a date says nothing", () => {
  expect(chapterDate(t, undefined, now)).toBeUndefined();
  expect(chapterDate(t, "soon", now)).toBeUndefined();
});

test("dates are worth showing when chapters arrived on different days", () => {
  const morning = { addedAt: new Date(2026, 5, 20, 8).toISOString() };
  const evening = { addedAt: new Date(2026, 5, 20, 20).toISOString() };
  const later = { addedAt: new Date(2026, 5, 27, 8).toISOString() };
  expect(datesDiffer([morning, evening, {}])).toBe(false);
  expect(datesDiffer([morning, evening, later])).toBe(true);
});
