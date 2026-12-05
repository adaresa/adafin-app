import { BlurView } from "expo-blur";
import { useAtomValue } from "jotai";
import { useCallback, useEffect, useRef } from "react";
import { Animated, Platform, StyleSheet, TVFocusGuideView } from "react-native";
import { animateTVSheetIn, tvSheetStyles } from "@/components/tv/tvSheet";
import { TVSyncPlaySheet } from "@/features/syncplay/TVSyncPlaySheet";
import useRouter from "@/hooks/useAppRouter";
import { useTVBackPress } from "@/hooks/useTVBackPress";
import { tvSyncPlayModalAtom } from "@/utils/atoms/tvSyncPlayModal";
import { scaleSize } from "@/utils/scaleSize";
import { store } from "@/utils/store";

/**
 * SyncPlay on TV, as a sheet over the page it was opened from. A route and
 * not an overlay: only a route gets the remote's back button.
 */
export default function TVSyncPlayModal() {
  const router = useRouter();
  const seed = useAtomValue(tvSyncPlayModalAtom);
  const overlayOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(200)).current;

  useEffect(() => {
    animateTVSheetIn(overlayOpacity, sheetTranslateY);
    return () => store.set(tvSyncPlayModalAtom, null);
  }, [overlayOpacity, sheetTranslateY]);

  const close = useCallback(() => router.back(), [router]);

  useTVBackPress(() => {
    close();
    return true;
  }, [close]);

  return (
    <Animated.View style={[styles.overlay, { opacity: overlayOpacity }]}>
      <Animated.View style={{ transform: [{ translateY: sheetTranslateY }] }}>
        <BlurView intensity={80} tint='dark' style={styles.blur}>
          <TVFocusGuideView
            autoFocus
            trapFocusUp
            trapFocusDown
            trapFocusLeft
            trapFocusRight
            style={styles.content}
          >
            <TVSyncPlaySheet seed={seed} onClose={close} />
          </TVFocusGuideView>
        </BlurView>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: tvSheetStyles.overlay,
  blur: {
    borderTopLeftRadius: scaleSize(24),
    borderTopRightRadius: scaleSize(24),
    overflow: "hidden",
    // Android has no blur behind this, only a tint, and three rows of cards
    // over a page of text cannot be read through a tint.
    backgroundColor:
      Platform.OS === "android" ? "rgba(18, 18, 18, 0.92)" : undefined,
  },
  content: {
    paddingTop: scaleSize(32),
    paddingBottom: scaleSize(50),
    overflow: "visible",
  },
});
