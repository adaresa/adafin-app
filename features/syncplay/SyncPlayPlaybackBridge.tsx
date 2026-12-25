import { router, usePathname } from "expo-router";
import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { openDirectPlayer } from "@/features/player/openDirectPlayer";
import {
  followsGroupsInJsPlayer,
  isSyncPlayAvailable,
} from "@/features/syncplay/availability";
import { isGroupPlayerOpen } from "@/features/syncplay/groupPlayer";
import { useNativePlayer } from "@/providers/NativePlayerProvider";
import { useSyncPlay } from "@/providers/SyncPlayProvider";

/** Opens the player when the group starts an item; at the root so a launcher always exists. */
export function SyncPlayPlaybackBridge() {
  const sync = useSyncPlay();
  const { registerLauncher } = sync;
  const syncRef = useRef(sync);
  syncRef.current = sync;
  const { presentFromRequest } = useNativePlayer();
  const pathname = usePathname();
  const latest = useRef({ pathname, presentFromRequest });
  latest.current = { pathname, presentFromRequest };

  useEffect(() => {
    if (!isSyncPlayAvailable()) return;
    return registerLauncher(async (request) => {
      if (request.isCurrent?.() === false) return;
      if (followsGroupsInJsPlayer) {
        openDirectPlayer({
          itemId: request.itemId,
          playbackPositionTicks: request.startPositionTicks,
          offline: false,
        });
        return;
      }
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

  // The app went away before a player was up: nobody here to answer the group. An open player
  // tells picture in picture from a stop, and says so itself.
  useEffect(() => {
    if (!followsGroupsInJsPlayer) return;
    const subscription = AppState.addEventListener("change", (state) => {
      const { enabled, watching, suspendGroup } = syncRef.current;
      if (state !== "background" || !enabled || !watching) return;
      if (!isGroupPlayerOpen()) void suspendGroup().catch(() => {});
    });
    return () => subscription.remove();
  }, []);

  return null;
}
