import { router, usePathname } from "expo-router";
import { useEffect, useRef } from "react";
import { isSyncPlayAvailable } from "@/features/syncplay/availability";
import { useNativePlayer } from "@/providers/NativePlayerProvider";
import { useSyncPlay } from "@/providers/SyncPlayProvider";

/** Presents the native player when the group starts an item; at the root so a launcher always exists. */
export function SyncPlayPlaybackBridge() {
  const { registerLauncher } = useSyncPlay();
  const { presentFromRequest } = useNativePlayer();
  const pathname = usePathname();
  const latest = useRef({ pathname, presentFromRequest });
  latest.current = { pathname, presentFromRequest };

  useEffect(() => {
    if (!isSyncPlayAvailable()) return;
    return registerLauncher(async (request) => {
      if (request.isCurrent?.() === false) return;
      // The JS player does not follow the group: one still open (Live TV) would play under the native one.
      // Static router: a provider level useRouter() disturbs the native tabs.
      if (latest.current.pathname.endsWith("/player/direct-player"))
        router.back();
      const presented = await latest.current.presentFromRequest(
        {
          itemId: request.itemId,
          playbackPositionTicks: request.startPositionTicks,
          offline: false,
        },
        { isCurrent: request.isCurrent },
      );
      if (!presented && request.isCurrent?.() !== false)
        throw new Error("Native SyncPlay player could not be presented");
    });
  }, [registerLauncher]);

  return null;
}
