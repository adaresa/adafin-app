import { useSegments } from "expo-router";
import { useAtomValue } from "jotai";
import { type RefObject, useEffect, useRef } from "react";
import type { ScrollViewInstance } from "react-native";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { useRefreshLibraryOnFocus } from "@/hooks/useRefreshLibraryOnFocus";
import { useInvalidatePlaybackProgressCache } from "@/hooks/useRevalidatePlaybackProgressCache";
import { useDownload } from "@/providers/DownloadProvider";
import { useIntroSheet } from "@/providers/IntroSheetProvider";
import { pendingAccountSaveAtom } from "@/providers/JellyfinProvider";
import { eventBus } from "@/utils/eventBus";
import { storage } from "@/utils/mmkv";

/** Upstream waits this long before the first launch's intro sheet. */
const INTRO_DELAY_MS = 1000;

/**
 * What upstream's phone Home did besides drawing rows, kept for ours:
 *
 * - the first launch's intro sheet (learned fact
 *   `intro-modal-trigger-location`: the trigger lives in Home, after the
 *   post-sign-in save-account sheet);
 * - the downloads' cache clean-up;
 * - fresh watch progress when the connection comes back, and fresh rows when
 *   Home is focused again (the LibraryChanged socket event's safety net);
 * - scrolling to the top when the Home tab is tapped again.
 */
export const useHomeLifecycle = (
  scrollRef: RefObject<ScrollViewInstance | null>,
) => {
  const { showIntro } = useIntroSheet();
  const pendingAccountSave = useAtomValue(pendingAccountSaveAtom);
  const { cleanCacheDirectory } = useDownload();
  const { isConnected } = useNetworkStatus();
  const invalidateCache = useInvalidatePlaybackProgressCache();
  const wasConnected = useRef<boolean | null>(false);

  useRefreshLibraryOnFocus();

  useEffect(() => {
    if (storage.getBoolean("hasShownIntro") || pendingAccountSave) return;
    const timer = setTimeout(showIntro, INTRO_DELAY_MS);
    return () => clearTimeout(timer);
  }, [showIntro, pendingAccountSave]);

  useEffect(() => {
    cleanCacheDirectory().catch(() =>
      console.error("Something went wrong cleaning cache directory"),
    );
  }, []);

  useEffect(() => {
    if (isConnected && !wasConnected.current) invalidateCache();
    wasConnected.current = isConnected;
  }, [isConnected, invalidateCache]);

  const segments = useSegments() as string[];
  useEffect(
    () =>
      eventBus.on("scrollToTop", () => {
        if (segments[2] === "(home)") {
          scrollRef.current?.scrollTo({ y: 0, animated: true });
        }
      }),
    [segments, scrollRef],
  );
};
