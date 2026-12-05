import { READ_SORT_STORAGE_KEY } from "@/constants/Manhwa";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import type { KeyValueStorage } from "@/features/manhwa/progress/progressQueue";

export type SeriesSort = "title" | "lastRead";
export const SERIES_SORTS: readonly SeriesSort[] = ["title", "lastRead"];

/** Last read until one was chosen. */
export const readSort = (
  storage: Pick<KeyValueStorage, "getString">,
): SeriesSort =>
  storage.getString(READ_SORT_STORAGE_KEY) === "title" ? "title" : "lastRead";

/** Last read puts the never read after the rest; ties and those go A to Z. */
export const sortSeries = (
  series: readonly LibrarySeries[],
  sort: SeriesSort,
): LibrarySeries[] => {
  const byTitle = (a: LibrarySeries, b: LibrarySeries) =>
    a.title.localeCompare(b.title);
  if (sort === "title") return [...series].sort(byTitle);
  const read = (entry: LibrarySeries) =>
    Date.parse(entry.lastReadAt ?? "") || 0;
  return [...series].sort((a, b) => read(b) - read(a) || byTitle(a, b));
};
