// Where a chapter was left, to the tile. The server and Continue count source
// pages, and one can run to dozens of screens; this stays on the device.
import {
  MANHWA_STRIP_PLACES_LIMIT,
  MANHWA_STRIP_PLACES_STORAGE_KEY,
} from "@/constants/Manhwa";
import type { ReaderPage } from "@/features/manhwa/reader/pages";
import { storage } from "@/utils/mmkv";
import type { ProgressScope } from "./progressQueue";

interface StripPlace extends ProgressScope {
  bookId: string;
  /** 1-based tile. */
  position: number;
  /** The strip it counts in: another edition's tiles are cut differently. */
  count: number;
  version?: string;
  modified: string;
}

const isStripPlace = (value: unknown): value is StripPlace => {
  if (typeof value !== "object" || value === null) return false;
  const place = value as Record<string, unknown>;
  return (
    typeof place.serverKey === "string" &&
    typeof place.userId === "string" &&
    typeof place.bookId === "string" &&
    typeof place.position === "number" &&
    typeof place.count === "number" &&
    typeof place.modified === "string"
  );
};

const load = (): StripPlace[] => {
  try {
    const raw = storage.getString(MANHWA_STRIP_PLACES_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(isStripPlace) : [];
  } catch {
    return [];
  }
};

const isOf = (place: StripPlace, scope: ProgressScope, bookId: string) =>
  place.serverKey === scope.serverKey &&
  place.userId === scope.userId &&
  place.bookId === bookId;

export const forgetStripPlace = (scope: ProgressScope, bookId: string) => {
  const places = load();
  const kept = places.filter((place) => !isOf(place, scope, bookId));
  if (kept.length < places.length) {
    storage.set(MANHWA_STRIP_PLACES_STORAGE_KEY, JSON.stringify(kept));
  }
};

/** Newest first, the oldest dropped past the limit. */
export const rememberStripPlace = (
  { serverKey, userId }: ProgressScope,
  bookId: string,
  pages: readonly ReaderPage[],
  position: number,
  modified: string,
) => {
  const scope = { serverKey, userId };
  const version = pages[0]?.version;
  const place: StripPlace = {
    ...scope,
    bookId,
    position,
    count: pages.length,
    ...(version ? { version } : {}),
    modified,
  };
  const others = load().filter((known) => !isOf(known, scope, bookId));
  storage.set(
    MANHWA_STRIP_PLACES_STORAGE_KEY,
    JSON.stringify([place, ...others].slice(0, MANHWA_STRIP_PLACES_LIMIT)),
  );
};

/** Undefined for a strip cut differently from the one it was left in. */
export const stripPlaceIn = (
  scope: ProgressScope,
  bookId: string,
  pages: readonly ReaderPage[],
): { position: number; modified: string } | undefined => {
  const place = load().find((known) => isOf(known, scope, bookId));
  if (!place || place.count !== pages.length) return undefined;
  const version = pages[0]?.version;
  if (place.version && version && place.version !== version) return undefined;
  if (place.position < 1 || place.position > pages.length) return undefined;
  return { position: place.position, modified: place.modified };
};
