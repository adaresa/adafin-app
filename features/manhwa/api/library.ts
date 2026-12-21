export interface ResumeTarget {
  bookId: string;
  number: string;
  page: number;
  pages: number;
}

export interface LibrarySeries {
  id: string;
  title: string;
  coverUrl?: string;
  author: string;
  status: string;
  genres: string[];
  description: string;
  chapters: number;
  read: number;
  /** Chapter numbers released since this profile last caught up. */
  newChapters: string[];
  lastReadAt?: string;
  /** When the newest chapter was added, read or not. */
  addedAt?: string;
  /** When the newest of `newChapters` came; else the chapters' dates. */
  newAt?: string;
  resume: ResumeTarget | null;
  progressUnavailable: boolean;
}

/** `lastReadAt` is the read's own time: a late-synced read keeps its place. */
export const continueReading = (series: LibrarySeries[]): LibrarySeries[] =>
  series
    .filter((entry) => entry.resume && entry.lastReadAt)
    .sort(
      (a, b) => Date.parse(b.lastReadAt ?? "") - Date.parse(a.lastReadAt ?? ""),
    );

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
