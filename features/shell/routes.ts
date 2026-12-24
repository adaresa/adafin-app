import { Platform } from "react-native";

// The account screen is not the (account) group's index, which would match `/`
// and could take cold boot away from Home.
export const ACCOUNT_HREF = "/account" as const;
export const SETTINGS_HREF = "/settings" as const;
export const SESSIONS_HREF = "/sessions" as const;
export const ADVANCED_SETTINGS_HREF = "/settings/advanced/page" as const;
export const ABOUT_HREF = "/settings/about/page" as const;
export const DOWNLOAD_SETTINGS_HREF = "/download-settings" as const;
export const SWITCH_ACCOUNT_HREF = "/switch-account" as const;

// Spelled out with the group: a phone tab has to be named to be switched to
// from the account sheet. In a browser each tab has an address of its own, so
// a reload or a shared link comes back to it: every tab's `index` is "/".
const tabHref = <Tab extends string, Page extends string>(
  phone: Tab,
  browser: Page,
) => (Platform.OS === "web" ? browser : phone);
export const HOME_HREF = "/(auth)/(tabs)/(home)" as const;
export const WATCH_HREF = tabHref(
  "/(auth)/(tabs)/(libraries)",
  "/(auth)/(tabs)/(libraries)/watch",
);
export const READ_HREF = tabHref(
  "/(auth)/(tabs)/(manhwa)",
  "/(auth)/(tabs)/(manhwa)/read",
);
export const SEARCH_HREF = tabHref(
  "/(auth)/(tabs)/(search)",
  "/(auth)/(tabs)/(search)/search",
);
/** The page a tab's stack begins with. */
export const tabRoot = (browser: "watch" | "read" | "search") =>
  tabHref("index", browser);
export const WATCH_FAVORITES_HREF =
  "/(auth)/(tabs)/(libraries)/favorites" as const;
export const WATCH_WATCHLISTS_HREF =
  "/(auth)/(tabs)/(libraries)/watchlists" as const;

/** The Downloads tab's group. It must sort after `(home)` (see its layout). */
export const DOWNLOADS_TAB = "(saved)" as const;
export const DOWNLOADS_TAB_HREF = "/(auth)/(tabs)/(saved)" as const;
