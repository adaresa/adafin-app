import { READ_SORT_STORAGE_KEY } from "@/constants/Manhwa";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import type { KeyValueStorage } from "@/features/manhwa/progress/progressQueue";

export type SeriesSort = "lastRead" | "newest" | "title";
export const SERIES_SORTS: readonly SeriesSort[] = [
  "lastRead",
  "newest",
  "title",
];

/** Last read until one was chosen. */
export const readSort = (
  storage: Pick<KeyValueStorage, "getString">,
): SeriesSort =>
  SERIES_SORTS.find(
    (sort) => sort === storage.getString(READ_SORT_STORAGE_KEY),
  ) ?? "lastRead";

/** By date, those without one go after the rest; ties and those go A to Z. */
export const sortSeries = (
  series: readonly LibrarySeries[],
  sort: SeriesSort,
): LibrarySeries[] => {
  const byTitle = (a: LibrarySeries, b: LibrarySeries) =>
    a.title.localeCompare(b.title);
  if (sort === "title") return [...series].sort(byTitle);
  const at = (entry: LibrarySeries) =>
    Date.parse((sort === "newest" ? entry.addedAt : entry.lastReadAt) ?? "") ||
    0;
  return [...series].sort((a, b) => at(b) - at(a) || byTitle(a, b));
};
