/**
 * "Remove from Continue" (M10, design brief §3): a title taken out of Home's
 * Continue and Read's Continue reading on this device, for this user. Its
 * progress stays; it comes back on its own once there is new activity on it
 * (you watch or read further, on any device).
 *
 * Stored per server and user. With the server's Home feed
 * (`features.home.hide`) the hides also live on the server, shared by every
 * device, and its feed leaves them out; this store then bridges the moment
 * between a tap and the feed's next answer, and covers a call that failed.
 * The record maps onto that call one to one (`hideRequestBody`), and the
 * server applies the same rule (`isHidden`).
 *
 * Pure rules plus a small store on MMKV, in memory in tests.
 */
import { CONTINUE_HIDES_LIMIT } from "@/constants/Home";
import type { KeyValueStorage } from "@/features/manhwa/progress/progressQueue";
import type { HomeEntry } from "./feed";

export interface ContinueHide {
  /** The title: one hide per show, film or series (`HomeEntry.titleKey`). */
  titleKey: string;
  /** The unit the card showed (an episode, a chapter's series entry). */
  key: string;
  /** The title's last activity when it was hidden, the feed's own clock. */
  activityAt?: number;
  /** When it was hidden, the device's clock. */
  hiddenAt: number;
}

export interface HideScope {
  /** `serverKey()` of the Jellyfin server. */
  server: string;
  userId: string;
}

/** The record a hide of `entry` makes. */
export const hideOf = (entry: HomeEntry, now: number): ContinueHide => ({
  titleKey: entry.titleKey,
  key: entry.key,
  ...(entry.activityAt !== undefined ? { activityAt: entry.activityAt } : {}),
  hiddenAt: now,
});

/**
 * Whether a hide still covers an entry. New activity ends it: the entry's
 * last activity is after the one it was hidden at. When the feed knew no
 * activity time then, the moment of the hide stands in (a device clock
 * against the server's, so only as a fallback). An entry with no activity
 * time at all stays hidden while it shows the same unit.
 */
export const isHidden = (hide: ContinueHide, entry: HomeEntry): boolean => {
  if (hide.titleKey !== entry.titleKey) return false;
  if (entry.activityAt === undefined) {
    return hide.activityAt !== undefined || hide.key === entry.key;
  }
  return entry.activityAt <= (hide.activityAt ?? hide.hiddenAt);
};

/** A row without the titles hidden on this device. */
export const applyHides = <T extends HomeEntry>(
  entries: readonly T[],
  hides: readonly ContinueHide[],
): T[] => {
  if (hides.length === 0) return entries as T[];
  const byTitle = new Map(hides.map((hide) => [hide.titleKey, hide]));
  return entries.filter((entry) => {
    const hide = byTitle.get(entry.titleKey);
    return !hide || !isHidden(hide, entry);
  });
};

/**
 * What the server's hide call is sent: the title, the unit and the activity
 * it was hidden at, so the server applies the same "new activity brings it
 * back" rule.
 */
export const hideRequestBody = (hide: ContinueHide) => ({
  titleKey: hide.titleKey,
  key: hide.key,
  ...(hide.activityAt !== undefined
    ? { activityAt: new Date(hide.activityAt).toISOString() }
    : {}),
});

const scopeKey = (scope: HideScope) => `${scope.server}|${scope.userId}`;

const isHide = (value: unknown): value is ContinueHide => {
  if (typeof value !== "object" || value === null) return false;
  const hide = value as Record<string, unknown>;
  return (
    typeof hide.titleKey === "string" &&
    typeof hide.key === "string" &&
    typeof hide.hiddenAt === "number" &&
    (hide.activityAt === undefined || typeof hide.activityAt === "number")
  );
};

/**
 * The hides on disk, one list per server and user. Hiding a title again
 * replaces its record; each list keeps the newest `limit` hides.
 */
export class ContinueHideStore {
  readonly #storage: KeyValueStorage;
  readonly #key: string;
  readonly #limit: number;
  readonly #listeners = new Set<() => void>();
  #cache: Record<string, ContinueHide[]> | undefined;
  /** Bumped by every change, for useSyncExternalStore. */
  version = 0;

  constructor(
    storage: KeyValueStorage,
    key: string,
    limit = CONTINUE_HIDES_LIMIT,
  ) {
    this.#storage = storage;
    this.#key = key;
    this.#limit = limit;
  }

  #all(): Record<string, ContinueHide[]> {
    if (this.#cache) return this.#cache;
    let parsed: unknown;
    try {
      const raw = this.#storage.getString(this.#key);
      parsed = raw ? JSON.parse(raw) : {};
    } catch {
      parsed = {};
    }
    const all: Record<string, ContinueHide[]> = {};
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      !Array.isArray(parsed)
    ) {
      for (const [scope, list] of Object.entries(parsed)) {
        if (Array.isArray(list)) all[scope] = list.filter(isHide);
      }
    }
    this.#cache = all;
    return all;
  }

  #save(all: Record<string, ContinueHide[]>) {
    this.#cache = all;
    this.#storage.set(this.#key, JSON.stringify(all));
    this.version += 1;
    for (const listener of this.#listeners) listener();
  }

  /** The hides of one account; the same array until something changes. */
  list(scope: HideScope): ContinueHide[] {
    return this.#all()[scopeKey(scope)] ?? EMPTY;
  }

  hide(scope: HideScope, hide: ContinueHide): void {
    const all = this.#all();
    const key = scopeKey(scope);
    const list = (all[key] ?? []).filter(
      (known) => known.titleKey !== hide.titleKey,
    );
    const next = [hide, ...list]
      .sort((a, b) => b.hiddenAt - a.hiddenAt)
      .slice(0, this.#limit);
    this.#save({ ...all, [key]: next });
  }

  /** Puts a title back (an undo). */
  unhide(scope: HideScope, titleKey: string): void {
    const all = this.#all();
    const key = scopeKey(scope);
    const list = all[key];
    if (!list?.some((hide) => hide.titleKey === titleKey)) return;
    this.#save({
      ...all,
      [key]: list.filter((hide) => hide.titleKey !== titleKey),
    });
  }

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };
}

const EMPTY: ContinueHide[] = [];
