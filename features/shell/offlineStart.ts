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
 * Open Downloads, stay, or wait. It waits while the route is `(tabs)` itself:
 * navigating then loses to the layout's redirect to Home. Only Home's root
 * moves, so a deep link or a tab picked meanwhile is left alone.
 */
export const launchDecision = (
  offline: boolean,
  segments: readonly string[],
): "downloads" | "stay" | "wait" => {
  const at = segments.at(-1);
  if (at === "(tabs)") return "wait";
  return offline && at === "(home)" ? "downloads" : "stay";
};

// Once per JavaScript process; a later loss of connection never moves the user.
let decided = false;

export const resetOfflineStart = () => {
  decided = false;
};

/** Opens the Downloads tab when the app starts with no connection. Phones only. */
export function useOfflineStart() {
  const router = useRouter();
  const segments = useSegments() as readonly string[];
  const [offline, setOffline] = useState<boolean | null>(null);

  // Development runs an effect twice; the cleaned-up run must not use up the launch.
  useEffect(() => {
    if (decided || Platform.isTV) return;
    let mounted = true;
    NetInfo.fetch()
      .then((state) => {
        if (mounted) setOffline(isOffline(state));
      })
      .catch(() => {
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
