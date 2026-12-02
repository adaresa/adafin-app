/** Read's All series order (M10): last read first, or A to Z. Pure. */
import { READ_SORT_STORAGE_KEY } from "@/constants/Manhwa";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import type { KeyValueStorage } from "@/features/manhwa/progress/progressQueue";

export type SeriesSort = "title" | "lastRead";
export const SERIES_SORTS: readonly SeriesSort[] = ["title", "lastRead"];

/** The order last chosen on this device; last read until one was. */
export const readSort = (
  storage: Pick<KeyValueStorage, "getString">,
): SeriesSort =>
  storage.getString(READ_SORT_STORAGE_KEY) === "title" ? "title" : "lastRead";

/**
 * All series in the chosen order. Last read puts the series never read after
 * the rest; ties and the unread go A to Z.
 */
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
