import { useIsRestoring } from "@tanstack/react-query";
import { useSegments } from "expo-router";
import { useAtomValue } from "jotai";
import { type RefObject, useEffect, useRef } from "react";
import { Platform, type ScrollViewInstance } from "react-native";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { useRefreshLibraryOnFocus } from "@/hooks/useRefreshLibraryOnFocus";
import { useInvalidatePlaybackProgressCache } from "@/hooks/useRevalidatePlaybackProgressCache";
import { useDownload } from "@/providers/DownloadProvider";
import { useIntroSheet } from "@/providers/IntroSheetProvider";
import { pendingAccountSaveAtom } from "@/providers/JellyfinProvider";
import { eventBus } from "@/utils/eventBus";
import { storage } from "@/utils/mmkv";

const INTRO_DELAY_MS = 1000;

// The intro sheet waits for the post-sign-in save-account sheet; the focus
// refresh is the LibraryChanged socket event's safety net.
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
    // The intro speaks of the phone, its downloads among them.
    if (Platform.OS === "web") return;
    if (storage.getBoolean("hasShownIntro") || pendingAccountSave) return;
    const timer = setTimeout(showIntro, INTRO_DELAY_MS);
    return () => clearTimeout(timer);
  }, [showIntro, pendingAccountSave]);

  useEffect(() => {
    cleanCacheDirectory().catch(() =>
      console.error("Something went wrong cleaning cache directory"),
    );
  }, []);

  // Not while the persisted cache restores: it would put back, as fresh, the
  // answers this marks stale. Home's first effects run before the restore.
  const isRestoring = useIsRestoring();
  useEffect(() => {
    if (isRestoring) return;
    if (isConnected && !wasConnected.current) invalidateCache();
    wasConnected.current = isConnected;
  }, [isConnected, invalidateCache, isRestoring]);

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
