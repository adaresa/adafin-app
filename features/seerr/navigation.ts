import type { TabGroup } from "@/hooks/useTabGroup";

// The tab groups that mount the Seerr routes; `(tv-settings)` does not.
export const SEERR_TAB_GROUPS = [
  "(home)",
  "(libraries)",
  "(search)",
  "(more)",
  "(tv-favorites)",
  "(tv-watchlists)",
] as const;

export type SeerrTabGroup = (typeof SEERR_TAB_GROUPS)[number];

// Undefined outside those groups, where the caller renders no dead link.
export const seerrTabGroup = (
  tab: TabGroup | undefined,
): SeerrTabGroup | undefined => SEERR_TAB_GROUPS.find((group) => group === tab);

// For a page the person is already on: an unknown group must not swallow
// the action, so `(home)`, which every build mounts.
export const seerrTabGroupOrHome = (tab: TabGroup | undefined): SeerrTabGroup =>
  seerrTabGroup(tab) ?? "(home)";
