import type { ChapterInfo } from "@jellyfin/sdk/lib/generated-client/models";
import { ticksToMs } from "@/utils/time";

export interface ChapterMarker {
  positionMs: number;
  /** 0-100 of the media duration. */
  percent: number;
}

export interface ChapterEntry {
  chapter: ChapterInfo;
  positionMs: number;
  /** Undefined where the file only counts: a list then says "Chapter 3" itself. */
  name?: string;
}

const NUMBERED = /^(?:[^\d\s]+\s*)?0*(\d+)$/;
const BARE_NUMBER = /^\d+$/;
const TIMESTAMP = /^\d{1,2}:\d{2}(?::\d{2})?(?:[.,:]\d+)?$/;

/**
 * A chapter's name when it says something. "Chapitre 01" on the first chapter,
 * a bare number or a timestamp is only what the file's maker left in.
 */
export const chapterName = (
  name: string | null | undefined,
  index: number,
): string | undefined => {
  const trimmed = name?.trim();
  if (!trimmed || BARE_NUMBER.test(trimmed) || TIMESTAMP.test(trimmed)) {
    return undefined;
  }
  const number = NUMBERED.exec(trimmed)?.[1];
  return number && Number(number) === index + 1 ? undefined : trimmed;
};

export const sortedChapters = (
  chapters: ChapterInfo[] | null | undefined,
): ChapterEntry[] =>
  (chapters ?? [])
    .filter((c) => c.StartPositionTicks != null)
    .map((chapter) => ({
      chapter,
      positionMs: ticksToMs(chapter.StartPositionTicks),
    }))
    .sort((a, b) => a.positionMs - b.positionMs)
    .map((entry, index) => ({
      ...entry,
      name: chapterName(entry.chapter.Name, index),
    }));

export const chapterStartsMs = (
  chapters: ChapterInfo[] | null | undefined,
): number[] =>
  (chapters ?? [])
    .filter((c) => c.StartPositionTicks != null)
    .map((c) => ticksToMs(c.StartPositionTicks))
    .sort((a, b) => a - b);

/** Chapter markers within [0, durationMs]; empty when duration is unknown. */
export const chapterMarkers = (
  chapters: ChapterInfo[] | null | undefined,
  durationMs: number,
): ChapterMarker[] => {
  if (durationMs <= 0) return [];
  return chapterStartsMs(chapters)
    .filter((ms) => ms >= 0 && ms < durationMs)
    .map((ms) => ({ positionMs: ms, percent: (ms / durationMs) * 100 }));
};

/** The single gate for all chapter UI: at least two markers within the duration. */
export const hasChapterMarkers = (
  chapters: ChapterInfo[] | null | undefined,
  durationMs: number,
): boolean => chapterMarkers(chapters, durationMs).length > 1;

/** Index of the chapter containing `positionMs`, or -1 if before the first. */
export const currentChapterIndex = (
  positionMs: number,
  chapters: ChapterInfo[] | null | undefined,
): number => {
  const starts = chapterStartsMs(chapters);
  let index = -1;
  for (let i = 0; i < starts.length; i++) {
    if (positionMs >= starts[i]) index = i;
    else break;
  }
  return index;
};

/** The chapter containing `positionMs` and its place in the list, or null before the first. */
export const chapterAt = (
  positionMs: number,
  chapters: ChapterInfo[] | null | undefined,
): { index: number; name?: string } | null => {
  // Runs on every playback tick, so it sorts once instead of reusing currentChapterIndex.
  const sorted = sortedChapters(chapters);
  let index = -1;
  for (let i = 0; i < sorted.length; i++) {
    if (positionMs >= sorted[i].positionMs) index = i;
    else break;
  }
  return index < 0 ? null : { index, name: sorted[index].name };
};

/** `m:ss` (or `h:mm:ss` past an hour) label for a millisecond position. */
export const formatChapterTime = (positionMs: number): string => {
  const total = Math.max(0, Math.floor(positionMs / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${minutes}:${pad(seconds)}`;
};
