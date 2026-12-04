/**
 * The manhwa library's series, as the app keeps them. `parseLibrary` reads
 * the bridge's shape of a series (app-v1-spec §3.3), which Home's server feed
 * still sends, defensively: an entry without an id or title is skipped, a
 * field of the wrong type takes its empty value, unknown fields are ignored.
 */
import { resolveReference } from "@/utils/capabilities/parse";

export interface ResumeTarget {
  bookId: string;
  number: string;
  page: number;
  pages: number;
}

export interface LibrarySeries {
  id: string;
  title: string;
  /** Absolute cover URL, or undefined when the server gave none. */
  coverUrl?: string;
  author: string;
  status: string;
  genres: string[];
  description: string;
  chapters: number;
  read: number;
  /** Chapter numbers released since this profile last caught up. */
  newChapters: string[];
  /** ISO time the series was last read, when it was ever started. */
  lastReadAt?: string;
  /**
   * ISO time the newest of `newChapters` arrived. Optional and not sent by
   * the bridge yet (it keeps the time): Read's New chapters groups by it, and
   * falls back to the chapters' own dates without it.
   */
  newAt?: string;
  resume: ResumeTarget | null;
  progressUnavailable: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

const count = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;

const parseResume = (value: unknown): ResumeTarget | null => {
  if (!isRecord(value) || typeof value.bookId !== "string" || !value.bookId) {
    return null;
  }
  return {
    bookId: value.bookId,
    number: text(value.number) || String(value.number ?? ""),
    page: Math.max(1, count(value.page)),
    pages: count(value.pages),
  };
};

const parseSeries = (
  value: unknown,
  libraryUrl: string,
): LibrarySeries | undefined => {
  if (!isRecord(value)) return;
  const id = text(value.id);
  const title = text(value.title);
  if (!id || !title) return;
  const lastReadAt = text(value.lastReadAt);
  const newAt = text(value.newAt);
  return {
    id,
    title,
    coverUrl: resolveReference(value.cover, libraryUrl),
    author: text(value.author),
    status: text(value.status),
    genres: Array.isArray(value.genres)
      ? value.genres.filter(
          (genre): genre is string => typeof genre === "string",
        )
      : [],
    description: text(value.description),
    chapters: count(value.chapters),
    read: count(value.read),
    newChapters: Array.isArray(value.new)
      ? value.new.map(String).filter(Boolean)
      : [],
    ...(lastReadAt && !Number.isNaN(Date.parse(lastReadAt))
      ? { lastReadAt }
      : {}),
    ...(newAt && !Number.isNaN(Date.parse(newAt)) ? { newAt } : {}),
    resume: parseResume(value.resume),
    progressUnavailable: value.progressUnavailable === true,
  };
};

export const parseLibrary = (
  body: unknown,
  libraryUrl: string,
): LibrarySeries[] => {
  const series =
    isRecord(body) && Array.isArray(body.series) ? body.series : [];
  return series
    .map((entry) => parseSeries(entry, libraryUrl))
    .filter((entry): entry is LibrarySeries => entry !== undefined);
};

/**
 * Continue Reading: every series with somewhere to resume and a time it was
 * read, newest first (`lastReadAt` is the read's own time, so an offline
 * read synced later keeps its place).
 */
export const continueReading = (series: LibrarySeries[]): LibrarySeries[] =>
  series
    .filter((entry) => entry.resume && entry.lastReadAt)
    .sort(
      (a, b) => Date.parse(b.lastReadAt ?? "") - Date.parse(a.lastReadAt ?? ""),
    );

/** The device-only title search, a case-insensitive substring as on the web. */
export const filterByTitle = (
  series: LibrarySeries[],
  query: string,
): LibrarySeries[] => {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return series;
  return series.filter((entry) =>
    entry.title.toLocaleLowerCase().includes(needle),
  );
};
