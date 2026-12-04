import { useSegments } from "expo-router";
import { useEffect } from "react";
import { Platform } from "react-native";
import {
  disableTVMenuKeyInterception,
  enableTVMenuKeyInterception,
  useTVBackPress,
} from "./useTVBackPress";

export { enableTVMenuKeyInterception } from "./useTVBackPress";

/** Every tab group: the phone bar's, and the TV bar's (utils/tvTabs.ts). */
const TAB_ROUTES = [
  "(home)",
  "(search)",
  "(libraries)",
  "(more)",
  "(tv-favorites)",
  "(tv-watchlists)",
  "(tv-settings)",
] as const;

export type TabRoute = (typeof TAB_ROUTES)[number];

export function isTabRoute(s: string): s is TabRoute {
  return (TAB_ROUTES as readonly string[]).includes(s);
}

export function isAtTabRoot(segments: string[]): boolean {
  return isTabRoute(segments[segments.length - 1]);
}

function getCurrentTab(segments: string[]): TabRoute | undefined {
  return segments.find(isTabRoute);
}

/** Keeps tvOS menu key interception off on the home tab root, so it exits the app. */
export function useTVHomeBackHandler() {
  const segments = useSegments();

  const currentTab = getCurrentTab(segments);
  const atTabRoot = isAtTabRoot(segments);
  const isOnHomeRoot = atTabRoot && currentTab === "(home)";

  useEffect(() => {
    if (!Platform.isTV) return;

    if (isOnHomeRoot) {
      disableTVMenuKeyInterception();
      return;
    }

    enableTVMenuKeyInterception();
  }, [isOnHomeRoot]);
}

/**
 * Back at a non-Home tab root on Android TV goes to Home: the Stack behind its
 * nav bar has no tab-level back handling and would exit the tab navigator.
 */
export function useTVTabRootBackHandler(
  onNavigateHome: () => void,
  isAtTabRoot: boolean,
  currentTab: string | undefined,
) {
  useTVBackPress(() => {
    if (!Platform.isTV || Platform.OS !== "android") return false;
    if (!isAtTabRoot || currentTab === "(home)") return false;
    onNavigateHome();
    return true;
  }, [isAtTabRoot, currentTab, onNavigateHome]);
}
