import { requireOptionalNativeModule } from "expo";
import { useEffect } from "react";
import { Platform } from "react-native";

type DisplayModeModule = {
  matchDisplayRefreshRate?: (contentFrameRate: number) => Promise<void>;
  restoreDisplayRefreshRate?: () => Promise<void>;
};

// Every switch turns the screen black for a moment, so the next episode's player takes over the
// rate instead of the TV switching back and forth.
const RESTORE_DELAY_MS = 500;

const displayModeModule = (): DisplayModeModule | null =>
  Platform.OS === "android" && Platform.isTV
    ? requireOptionalNativeModule<DisplayModeModule>("MpvPlayer")
    : null;

/** False on a TV app built before the player could switch the display's mode. */
export const canMatchDisplayRefreshRate = (): boolean =>
  typeof displayModeModule()?.matchDisplayRefreshRate === "function";

let openPlayers = 0;
let isMatched = false;
let pendingRestore: ReturnType<typeof setTimeout> | undefined;

/**
 * Runs the TV at the video's frame rate while a player is open. An unknown rate, as while the
 * next episode loads, leaves the TV as it is.
 */
export const useMatchDisplayRefreshRate = (
  contentFrameRate: number | null | undefined,
  enabled: boolean,
) => {
  useEffect(() => {
    openPlayers += 1;
    clearTimeout(pendingRestore);
    return () => {
      openPlayers -= 1;
      if (openPlayers > 0 || !isMatched) return;
      pendingRestore = setTimeout(() => {
        isMatched = false;
        displayModeModule()
          ?.restoreDisplayRefreshRate?.()
          .catch(() => {});
      }, RESTORE_DELAY_MS);
    };
  }, []);

  useEffect(() => {
    if (!enabled || !contentFrameRate || !canMatchDisplayRefreshRate()) return;
    isMatched = true;
    displayModeModule()
      ?.matchDisplayRefreshRate?.(contentFrameRate)
      .catch(() => {});
  }, [contentFrameRate, enabled]);
};
