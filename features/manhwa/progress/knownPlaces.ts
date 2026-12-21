// The newest place this device knows per series and account, kept after the
// queue has sent it: a cached library (Home's is on disk) can lag the reader.
// As `resumePage`: the device wins when at least as new as the server.
import { MANHWA_KNOWN_PLACES_LIMIT } from "@/constants/Manhwa";
import type { LibrarySeries } from "@/features/manhwa/api/library";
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
  number?: string;
  /** 1-based page; equal to `pages` means the chapter was finished. */
  page: number;
  pages: number;
  /** Device clock, ms since the epoch. */
  at: number;
  /** Lets a finished chapter move Continue on when the list is not cached. */
  next?: NextChapter;
}

export interface NextChapter {
  bookId: string;
  number: string;
  pages: number;
  /** Where it was left, when it is started. */
  page?: number;
}

const time = (iso: string | undefined): number | undefined => {
  if (!iso) return undefined;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? undefined : parsed;
};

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
      // Missing fields come from the same chapter's older place.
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

const isAfter = (target: { number: string }, place: KnownPlace) => {
  const a = Number.parseFloat(target.number);
  const b = Number.parseFloat(place.number ?? "");
  return !Number.isNaN(a) && !Number.isNaN(b) && a > b;
};

/**
 * The device's place wins when at least as new as the server's last read: a
 * chapter in progress resumes at its page, a finished one moves to the next
 * known chapter or else shows itself (the library's older target never stands
 * in). `lastReadAt` becomes the device's time, which orders Continue.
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
  const number =
    place.number ?? (resume?.bookId === place.bookId ? resume.number : "");
  if (!finished) {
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
        page: next.page ?? 1,
        pages: next.pages,
      },
    };
  }
  // A library already past the finished chapter keeps its target.
  if (resume && resume.bookId !== place.bookId && isAfter(resume, place)) {
    return { ...series, lastReadAt };
  }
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

/** One place per series and account, at most `limit` (oldest dropped). */
export class KnownPlaces {
  readonly #storage: KeyValueStorage;
  readonly #key: string;
  readonly #limit: number;
  readonly #listeners = new Set<() => void>();
  #cache: KnownPlace[] | undefined;
  /** For useSyncExternalStore. */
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

  /** A read older than the series' known place is ignored. */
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
    this.#save(next);
  }

  #save(places: KnownPlace[]) {
    this.#cache = places;
    this.#storage.set(this.#key, JSON.stringify(places));
    this.version += 1;
    for (const listener of this.#listeners) listener();
  }

  /** Only while the series' newest place is in this chapter. */
  forget(scope: ProgressScope, bookId: string): void {
    const next = this.all().filter(
      (place) =>
        place.serverKey !== scope.serverKey ||
        place.userId !== scope.userId ||
        place.bookId !== bookId,
    );
    if (next.length < this.all().length) this.#save(next);
  }

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };
}
