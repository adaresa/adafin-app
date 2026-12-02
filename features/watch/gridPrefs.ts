/**
 * What a library's grid remembers (M10): upstream's sort, order and filter
 * options, and the genres and years picked. One set per library, on this
 * device. Pure, plus two small MMKV helpers.
 */
import { WATCH_GRID_STORAGE_KEY } from "@/adafin/constants";
import type { KeyValueStorage } from "@/features/manhwa/progress/progressQueue";
import {
  type FilterByOption,
  SortByOption,
  SortOrderOption,
} from "@/utils/atoms/filters";

export interface GridPrefs {
  sortBy: SortByOption;
  sortOrder: SortOrderOption;
  filterBy: FilterByOption[];
  genres: string[];
  years: string[];
}

export const DEFAULT_GRID_PREFS: GridPrefs = {
  sortBy: SortByOption.SortName,
  sortOrder: SortOrderOption.Ascending,
  filterBy: [],
  genres: [],
  years: [],
};

/** No filter on: the grid lists the whole library. */
export const isFiltered = (prefs: GridPrefs): boolean =>
  prefs.filterBy.length + prefs.genres.length + prefs.years.length > 0;

const strings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];

const SORTS = new Set<string>(Object.values(SortByOption));
const ORDERS = new Set<string>(Object.values(SortOrderOption));

/** A saved set read defensively: anything unknown takes its default. */
export const parseGridPrefs = (value: unknown): GridPrefs => {
  if (typeof value !== "object" || value === null) return DEFAULT_GRID_PREFS;
  const saved = value as Record<string, unknown>;
  return {
    sortBy:
      typeof saved.sortBy === "string" && SORTS.has(saved.sortBy)
        ? (saved.sortBy as SortByOption)
        : DEFAULT_GRID_PREFS.sortBy,
    sortOrder:
      typeof saved.sortOrder === "string" && ORDERS.has(saved.sortOrder)
        ? (saved.sortOrder as SortOrderOption)
        : DEFAULT_GRID_PREFS.sortOrder,
    filterBy: strings(saved.filterBy) as FilterByOption[],
    genres: strings(saved.genres),
    years: strings(saved.years),
  };
};

const readAll = (
  storage: Pick<KeyValueStorage, "getString">,
): Record<string, unknown> => {
  try {
    const raw = storage.getString(WATCH_GRID_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
};

/** A library's saved choices; the defaults until it has some. */
export const readGridPrefs = (
  storage: Pick<KeyValueStorage, "getString">,
  libraryId: string,
): GridPrefs => parseGridPrefs(readAll(storage)[libraryId]);

export const writeGridPrefs = (
  storage: KeyValueStorage,
  libraryId: string,
  prefs: GridPrefs,
): void => {
  storage.set(
    WATCH_GRID_STORAGE_KEY,
    JSON.stringify({ ...readAll(storage), [libraryId]: prefs }),
  );
};
