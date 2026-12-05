import { useEffect, useRef } from "react";
import useRouter from "@/hooks/useAppRouter";

/**
 * Goes back, once, when what the screen showed no longer exists (the offline
 * series after its last episode is deleted). Out of the route file so it can
 * be tested: Expo Router would take a spec there for a route.
 */
export const useLeaveWhenGone = (gone: boolean) => {
  const router = useRouter();
  // The screen renders until navigation lands, and `router` may change identity.
  const hasLeft = useRef(false);

  useEffect(() => {
    if (!gone || hasLeft.current) return;
    hasLeft.current = true;
    // Nothing under it (a link, the last page of Downloads' stack): "GO_BACK was
    // not handled". Its offline content lives in Downloads.
    if (router.canGoBack?.() === false) {
      router.replace("/(auth)/(tabs)/(saved)");
      return;
    }
    router.back();
  }, [gone, router]);
};
