/**
 * Where the shell sends people. Settings, Sessions and the account screen live
 * in `app/(auth)/(account)/`, a modal stack above the tabs, at `/settings/...`
 * and `/sessions`, so every `router.push("/settings/...")` and deep link lands
 * on them. The account screen is not that group's index, which would match
 * `/` and could take cold boot away from Home.
 */
export const ACCOUNT_HREF = "/account" as const;
export const SETTINGS_HREF = "/settings" as const;
export const SESSIONS_HREF = "/sessions" as const;
export const ABOUT_HREF = "/settings/about/page" as const;
export const DOWNLOAD_SETTINGS_HREF = "/download-settings" as const;
export const SWITCH_ACCOUNT_HREF = "/switch-account" as const;

/**
 * Favorites and Watchlists, opened from the Watch tab's chips. Spelled out
 * with the group, because a phone tab has to be named to be switched to from
 * the account sheet.
 */
export const WATCH_FAVORITES_HREF =
  "/(auth)/(tabs)/(libraries)/favorites" as const;
export const WATCH_WATCHLISTS_HREF =
  "/(auth)/(tabs)/(libraries)/watchlists" as const;

/** The Downloads tab's group. It must sort after `(home)` (see its layout). */
export const DOWNLOADS_TAB = "(saved)" as const;
export const DOWNLOADS_TAB_HREF = "/(auth)/(tabs)/(saved)" as const;
