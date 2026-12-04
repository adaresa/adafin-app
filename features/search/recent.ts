// Per Jellyfin user. A search counts when a result was opened from it or the
// Search key was pressed, so half-typed words never land here.
import { atom } from "jotai";
import {
  SEARCH_RECENT_LIMIT,
  SEARCH_RECENT_STORAGE_KEY,
} from "@/constants/Search";
import { storage } from "@/utils/mmkv";
import { normalizeTitle } from "./model";

export const addRecent = (
  recent: readonly string[],
  query: string,
  limit: number = SEARCH_RECENT_LIMIT,
): string[] => {
  const text = query.trim().replace(/\s+/g, " ");
  if (!normalizeTitle(text)) return [...recent];
  const key = normalizeTitle(text);
  return [
    text,
    ...recent.filter((entry) => normalizeTitle(entry) !== key),
  ].slice(0, limit);
};

export const removeRecent = (
  recent: readonly string[],
  query: string,
): string[] => recent.filter((entry) => entry !== query);

type RecentStore = Record<string, string[]>;

const load = (): RecentStore => {
  try {
    const raw = storage.getString(SEARCH_RECENT_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return typeof parsed === "object" && parsed !== null
      ? (parsed as RecentStore)
      : {};
  } catch {
    return {};
  }
};

export const recentSearchesAtom = atom<RecentStore>(load());

export const updateRecentAtom = atom(
  null,
  (
    get,
    set,
    {
      owner,
      change,
    }: { owner: string; change: (recent: readonly string[]) => string[] },
  ) => {
    const store = get(recentSearchesAtom);
    const next = { ...store, [owner]: change(store[owner] ?? []) };
    set(recentSearchesAtom, next);
    storage.set(SEARCH_RECENT_STORAGE_KEY, JSON.stringify(next));
  },
);
