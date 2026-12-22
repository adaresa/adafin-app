import { useIsFocused } from "expo-router";
import { useEffect, useRef } from "react";
import useRouter from "@/hooks/useAppRouter";

/**
 * Goes back, once, when what the screen showed no longer exists (the offline
 * series after its last episode is deleted). Under another page it waits to be
 * on top: "back" would close that page instead. Out of the route file so it can
 * be tested: Expo Router would take a spec there for a route.
 */
export const useLeaveWhenGone = (gone: boolean) => {
  const router = useRouter();
  const focused = useIsFocused();
  // The screen renders until navigation lands, and `router` may change identity.
  const hasLeft = useRef(false);

  useEffect(() => {
    if (!gone || !focused || hasLeft.current) return;
    hasLeft.current = true;
    // Nothing under it (a link, the last page of Downloads' stack): "GO_BACK was
    // not handled". Its offline content lives in Downloads.
    if (router.canGoBack?.() === false) {
      router.replace("/(auth)/(tabs)/(saved)");
      return;
    }
    router.back();
  }, [gone, focused, router]);
};
