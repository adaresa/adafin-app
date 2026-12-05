import { Platform } from "react-native";

/**
 * iOS 26 draws the system search field in the tab bar (Search is the bar's
 * search tab), so the phone's Search keeps it there, under an empty and
 * transparent navigation bar. Older iOS and Android would draw it in the
 * header above the page, so they use the page's own field under the tab
 * header instead.
 */
export const USES_SYSTEM_SEARCH_FIELD =
  Platform.OS === "ios" &&
  !Platform.isTV &&
  Number.parseInt(String(Platform.Version), 10) >= 26;
