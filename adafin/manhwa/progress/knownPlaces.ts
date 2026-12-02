/**
 * The newest place this device knows for each series (M10): where the reader
 * last was, kept after the progress queue has sent it.
 *
 * Why it exists: the bridge library's resume target can lag the reader. The
 * queue empties once Komga has a read, but the library a card was drawn from
 * (Home's copy is on disk, the bridge reads Komga per request) can still hold
 * the page before it: a Continue card said "9 pages left" (page 8) while the
 * reader, which compares its own saved read with the server's, opened at page
 * 13. Cards, the heroes and Continue's order now use the same rule as the
 * reader (`resumePage` in `reader/pages.ts`): the device's read wins when it
 * is at least as new as the server's, and the library's target has no date of
 * its own beyond the series' `lastReadAt`.
 *
 * One place per series and account, the newest read of any of its chapters.
 * Pure rules plus a small store on MMKV, in memory in tests.
 */
import { MANHWA_KNOWN_PLACES_LIMIT } from "@/adafin/constants";
import type { LibrarySeries } from "@/adafin/manhwa/api/library";
import type {
  KeyValueStorage,
  ProgressEntry,
  ProgressScope,
} from "./progressQueue";

export interface KnownPlace {
  serverKey: string;
  userId: string;
  seriesId: string;
  bookId: string;
  /** The chapter number as the server spells it, when the reader knew it. */
  number?: string;
  /** 1-based page; equal to `pages` means the chapter was finished. */
  page: number;
  pages: number;
  /** When it was read, ms since the epoch (the device's clock). */
  at: number;
  /**
   * The chapter after this one, as the reader's server list had it (M15): a
   * finished chapter moves Continue on even when that list is not cached.
   */
  next?: NextChapter;
}

/** The chapter after a finished one, when the chapter list is at hand. */
export interface NextChapter {
  bookId: string;
  number: string;
  pages: number;
}

const time = (iso: string | undefined): number | undefined => {
  if (!iso) return undefined;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? undefined : parsed;
};

/** A queued read as a place, for reads queued before places were kept. */
export const placeFromEntry = (
  entry: ProgressEntry,
  number?: string,
): KnownPlace | undefined => {
  const at = time(entry.modified);
  if (at === undefined || !entry.seriesId) return undefined;
  return {
    serverKey: entry.serverKey,
    userId: entry.userId,
    seriesId: entry.seriesId,
    bookId: entry.bookId,
    ...(number ? { number } : {}),
    page: entry.position,
    pages: entry.pagesCount,
    at,
  };
};

/** The newest place per series among `places`, for one account. */
export const newestBySeries = (
  places: readonly KnownPlace[],
  scope: ProgressScope,
): Map<string, KnownPlace> => {
  const newest = new Map<string, KnownPlace>();
  for (const place of places) {
    if (place.serverKey !== scope.serverKey || place.userId !== scope.userId) {
      continue;
    }
    const before = newest.get(place.seriesId);
    if (!before || place.at > before.at) {
      // A place without a number or a next chapter takes the ones the same
      // chapter's older place had.
      const same = before?.bookId === place.bookId ? before : undefined;
      const number = place.number ?? same?.number;
      const next = place.next ?? same?.next;
      newest.set(place.seriesId, {
        ...place,
        ...(number ? { number } : {}),
        ...(next ? { next } : {}),
      });
    } else if (place.bookId === before.bookId) {
      const number = before.number ?? place.number;
      const next = before.next ?? place.next;
      if (number !== before.number || next !== before.next) {
        newest.set(place.seriesId, {
          ...before,
          ...(number ? { number } : {}),
          ...(next ? { next } : {}),
        });
      }
    }
  }
  return newest;
};

/** Whether `target` is a later chapter than `place`, when both numbers say. */
const isAfter = (target: { number: string }, place: KnownPlace) => {
  const a = Number.parseFloat(target.number);
  const b = Number.parseFloat(place.number ?? "");
  return !Number.isNaN(a) && !Number.isNaN(b) && a > b;
};

/**
 * A series as the newest known place has it. The device's place wins when it
 * is at least as new as the series' last read on the server (the reader's
 * rule: a tie goes to the device), and then:
 *
 * - a chapter in progress becomes the resume target at its page;
 * - a finished chapter moves the target to the next one when it is known
 *   (the cached chapter list, else the next chapter the reader kept with the
 *   place), else shows the finished chapter itself: the library's target is
 *   older than the device's read, so it never stands in (M15);
 * - `lastReadAt` becomes the device's time, which orders Continue.
 */
export const withNewestPlace = (
  series: LibrarySeries,
  place: KnownPlace | undefined,
  nextChapter?: (seriesId: string, bookId: string) => NextChapter | undefined,
): LibrarySeries => {
  if (!place || place.seriesId !== series.id) return series;
  const serverAt = time(series.lastReadAt);
  if (serverAt !== undefined && place.at < serverAt) return series;

  const lastReadAt = new Date(place.at).toISOString();
  const resume = series.resume;
  const finished = place.pages > 0 && place.page >= place.pages;
  if (!finished) {
    const number =
      place.number ?? (resume?.bookId === place.bookId ? resume.number : "");
    return {
      ...series,
      lastReadAt,
      resume: {
        bookId: place.bookId,
        number,
        page: Math.max(1, Math.floor(place.page)),
        pages: place.pages,
      },
    };
  }
  const next = nextChapter?.(series.id, place.bookId) ?? place.next;
  if (next) {
    return {
      ...series,
      lastReadAt,
      resume: {
        bookId: next.bookId,
        number: next.number,
        page: 1,
        pages: next.pages,
      },
    };
  }
  // A library already past the finished chapter (it heard of the read first)
  // keeps its target.
  if (resume && resume.bookId !== place.bookId && isAfter(resume, place)) {
    return { ...series, lastReadAt };
  }
  const number =
    place.number ?? (resume?.bookId === place.bookId ? resume.number : "");
  return {
    ...series,
    lastReadAt,
    resume: {
      bookId: place.bookId,
      number,
      page: place.pages,
      pages: place.pages,
    },
  };
};

const isNextChapter = (value: unknown): value is NextChapter => {
  if (typeof value !== "object" || value === null) return false;
  const next = value as Record<string, unknown>;
  return (
    typeof next.bookId === "string" &&
    typeof next.number === "string" &&
    typeof next.pages === "number"
  );
};

const isPlace = (value: unknown): value is KnownPlace => {
  if (typeof value !== "object" || value === null) return false;
  const place = value as Record<string, unknown>;
  return (
    typeof place.serverKey === "string" &&
    typeof place.userId === "string" &&
    typeof place.seriesId === "string" &&
    typeof place.bookId === "string" &&
    typeof place.page === "number" &&
    typeof place.pages === "number" &&
    typeof place.at === "number" &&
    (place.next === undefined || isNextChapter(place.next))
  );
};

/**
 * The places on disk. `remember` keeps one place per series and account, the
 * newest, and at most `limit` places in all (the oldest go first).
 */
export class KnownPlaces {
  readonly #storage: KeyValueStorage;
  readonly #key: string;
  readonly #limit: number;
  readonly #listeners = new Set<() => void>();
  #cache: KnownPlace[] | undefined;
  /** Bumped by every change, for useSyncExternalStore. */
  version = 0;

  constructor(
    storage: KeyValueStorage,
    key: string,
    limit = MANHWA_KNOWN_PLACES_LIMIT,
  ) {
    this.#storage = storage;
    this.#key = key;
    this.#limit = limit;
  }

  all(): KnownPlace[] {
    if (this.#cache) return this.#cache;
    try {
      const raw = this.#storage.getString(this.#key);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      this.#cache = Array.isArray(parsed) ? parsed.filter(isPlace) : [];
    } catch {
      this.#cache = [];
    }
    return this.#cache;
  }

  /** Records a read; an older one than the series' known place is ignored. */
  remember(place: KnownPlace): void {
    const others: KnownPlace[] = [];
    for (const known of this.all()) {
      const same =
        known.serverKey === place.serverKey &&
        known.userId === place.userId &&
        known.seriesId === place.seriesId;
      if (!same) {
        others.push(known);
      } else if (known.at > place.at) {
        return;
      }
    }
    const next = [...others, place]
      .sort((a, b) => b.at - a.at)
      .slice(0, this.#limit);
    this.#cache = next;
    this.#storage.set(this.#key, JSON.stringify(next));
    this.version += 1;
    for (const listener of this.#listeners) listener();
  }

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };
}
