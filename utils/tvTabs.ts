import type { Settings } from "@/utils/atoms/settings";

type WatchlistSettings = Partial<
  Pick<Settings, "streamyStatsServerUrl" | "hideWatchlistsTab">
>;

export const showsWatchlists = (settings?: WatchlistSettings | null) =>
  Boolean(settings?.streamyStatsServerUrl) && !settings?.hideWatchlistsTab;

// The TV bar has room for every section, so there is no More. Every group must sort
// after `(home)`: a shared route pushed from outside the tabs opens in the first one.
const TV_TAB_GROUPS = [
  "(home)",
  "(search)",
  "(tv-favorites)",
  "(tv-watchlists)",
  "(libraries)",
  "(tv-settings)",
] as const;

export type TVTabGroup = (typeof TV_TAB_GROUPS)[number];

export const tvTabGroups = (watchlists: boolean): TVTabGroup[] =>
  TV_TAB_GROUPS.filter((group) => watchlists || group !== "(tv-watchlists)");

/** A settings refresh can hide watchlists while open; pages in shared groups don't count. */
export const isTVTabGone = (
  currentTab: string | undefined,
  watchlists: boolean,
): boolean =>
  (TV_TAB_GROUPS as readonly string[]).includes(currentTab ?? "") &&
  !(tvTabGroups(watchlists) as string[]).includes(currentTab ?? "");
