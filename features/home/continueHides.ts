// "Remove from Continue": a hidden title comes back on new activity. With the
// server's `features.home.hide` the server keeps the hides too; this store
// covers the gap until the feed's next answer, and a failed call.
import { CONTINUE_HIDES_LIMIT } from "@/constants/Home";
import type { KeyValueStorage } from "@/features/manhwa/progress/progressQueue";
import type { HomeEntry } from "./feed";

export interface ContinueHide {
  titleKey: string;
  key: string;
  /** The feed's own clock. */
  activityAt?: number;
  /** The device's clock. */
  hiddenAt: number;
}

export interface HideScope {
  /** `serverKey()` of the Jellyfin server. */
  server: string;
  userId: string;
}

export const hideOf = (entry: HomeEntry, now: number): ContinueHide => ({
  titleKey: entry.titleKey,
  key: entry.key,
  ...(entry.activityAt !== undefined ? { activityAt: entry.activityAt } : {}),
  hiddenAt: now,
});

// The server applies the same rule. hiddenAt (device clock) stands in only
// when no activity time was known; with none now, the same unit stays hidden.
export const isHidden = (hide: ContinueHide, entry: HomeEntry): boolean => {
  if (hide.titleKey !== entry.titleKey) return false;
  if (entry.activityAt === undefined) {
    return hide.activityAt !== undefined || hide.key === entry.key;
  }
  return entry.activityAt <= (hide.activityAt ?? hide.hiddenAt);
};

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

// One list per server and user, keeping the newest `limit` hides.
export class ContinueHideStore {
  readonly #storage: KeyValueStorage;
  readonly #key: string;
  readonly #limit: number;
  readonly #listeners = new Set<() => void>();
  #cache: Record<string, ContinueHide[]> | undefined;
  /** For useSyncExternalStore. */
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

  /** The same array until something changes. */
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
