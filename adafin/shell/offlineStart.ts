import NetInfo, { type NetInfoState } from "@react-native-community/netinfo";
import { useSegments } from "expo-router";
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import useRouter from "@/hooks/useAppRouter";
import { DOWNLOADS_TAB_HREF } from "./routes";

type Connection = Pick<NetInfoState, "isConnected" | "isInternetReachable">;

/** No network at all, or one that reaches nothing (a captive portal, no route). */
export const isOffline = (state: Connection) =>
  state.isConnected === false || state.isInternetReachable === false;

/**
 * What a launch does once the connection is known (design brief §2.1:
 * offline, Downloads is the whole app): open Downloads, stay, or wait. It
 * waits while the route is `(tabs)` itself, which the tabs layout is sending on
 * to Home: navigating then loses to that redirect. Only Home's root moves, so
 * a deep link, or a tab the user picked while the check ran, is left alone.
 */
export const launchDecision = (
  offline: boolean,
  segments: readonly string[],
): "downloads" | "stay" | "wait" => {
  const at = segments.at(-1);
  if (at === "(tabs)") return "wait";
  return offline && at === "(home)" ? "downloads" : "stay";
};

// Once per JavaScript process: a launch, or a reload in development. A later
// loss of connection never moves the user; Home has its own offline state.
let decided = false;

/** Spec only: forget that this launch has been decided. */
export const resetOfflineStart = () => {
  decided = false;
};

/**
 * Opens the Downloads tab when the app starts with no connection, the way the
 * Read tab already shows the downloaded chapters offline. Mounted by the tabs
 * layout; phones only (there are no downloads on TV).
 */
export function useOfflineStart() {
  const router = useRouter();
  const segments = useSegments() as readonly string[];
  const [offline, setOffline] = useState<boolean | null>(null);

  // Asked on every mount until a launch is decided: development runs an
  // effect twice (mount, clean up, mount), and the cleaned-up run must not
  // use up the launch.
  useEffect(() => {
    if (decided || Platform.isTV) return;
    let mounted = true;
    NetInfo.fetch()
      .then((state) => {
        if (mounted) setOffline(isOffline(state));
      })
      .catch(() => {
        // No answer: stay on Home, which shows its own offline state.
        if (mounted) setOffline(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (decided || offline === null) return;
    const decision = launchDecision(offline, segments);
    if (decision === "wait") return;
    decided = true;
    if (decision === "downloads") router.navigate(DOWNLOADS_TAB_HREF);
  }, [offline, segments, router]);
}
