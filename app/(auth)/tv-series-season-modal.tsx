import { BlurView } from "expo-blur";
import { useAtomValue } from "jotai";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Animated,
  ScrollView,
  StyleSheet,
  TVFocusGuideView,
  View,
  type ViewInstance,
} from "react-native";
import { Text } from "@/components/common/Text";
import { TVCancelButton, TVOptionCard } from "@/components/tv";
import { animateTVSheetIn, tvSheetStyles } from "@/components/tv/tvSheet";
import { TVSheetTiming } from "@/constants/TVSheet";
import { useScaledTVTypography } from "@/constants/TVTypography";
import useRouter from "@/hooks/useAppRouter";
import { tvSeriesSeasonModalAtom } from "@/utils/atoms/tvSeriesSeasonModal";
import { requestTVFocus } from "@/utils/requestTVFocus";
import { store } from "@/utils/store";
import { createSubmission } from "@/utils/submission";

// Spec: hooks/useTVSeriesSeasonModal.test.tsx. It cannot sit next to this file,
// Expo Router turns everything under app/ into a route.
export default function TVSeriesSeasonModalPage() {
  const typography = useScaledTVTypography();
  const router = useRouter();
  const modalState = useAtomValue(tvSeriesSeasonModalAtom);
  const { t } = useTranslation();

  const [isReady, setIsReady] = useState(false);
  const firstCardRef = useRef<ViewInstance>(null);

  const overlayOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(200)).current;
  // Android TV can deliver one remote select twice in the same JS batch: the
  // sheet closes once, or the second router.back() pops the screen under it.
  const submission = useRef(createSubmission()).current;

  const initialSelectedIndex = useMemo(() => {
    if (!modalState?.seasons) return 0;
    const idx = modalState.seasons.findIndex((o) => o.selected);
    return Math.max(idx, 0);
  }, [modalState?.seasons]);

  useEffect(() => {
    submission.show();
    overlayOpacity.setValue(0);
    sheetTranslateY.setValue(200);

    animateTVSheetIn(overlayOpacity, sheetTranslateY);

    const timer = setTimeout(
      () => setIsReady(true),
      TVSheetTiming.contentDelayMs,
    );
    return () => {
      clearTimeout(timer);
      submission.dismiss();
      store.set(tvSeriesSeasonModalAtom, null);
    };
  }, [overlayOpacity, sheetTranslateY, submission]);

  useEffect(() => {
    if (isReady && firstCardRef.current) {
      const timer = setTimeout(() => {
        requestTVFocus(firstCardRef.current);
      }, TVSheetTiming.focusDelayMs);
      return () => clearTimeout(timer);
    }
  }, [isReady]);

  const close = () => {
    store.set(tvSeriesSeasonModalAtom, null);
    router.back();
  };

  const handleSelect = (seasonIndex: number) => {
    if (!modalState || !submission.dismiss()) return;
    modalState.onSeasonSelect(seasonIndex);
    close();
  };

  const handleCancel = () => {
    if (!submission.dismiss()) return;
    close();
  };

  if (!modalState) {
    return null;
  }

  return (
    <Animated.View style={[styles.overlay, { opacity: overlayOpacity }]}>
      <Animated.View
        style={[
          styles.sheetContainer,
          { transform: [{ translateY: sheetTranslateY }] },
        ]}
      >
        <BlurView intensity={80} tint='dark' style={styles.blurContainer}>
          <TVFocusGuideView
            autoFocus
            trapFocusUp
            trapFocusDown
            trapFocusLeft
            trapFocusRight
            style={styles.content}
          >
            <Text style={[styles.title, { fontSize: typography.callout }]}>
              {t("item_card.select_season")}
            </Text>

            {isReady && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.scrollView}
                contentContainerStyle={styles.scrollContent}
              >
                {modalState.seasons.map((season, index) => (
                  <TVOptionCard
                    key={season.value}
                    ref={
                      index === initialSelectedIndex ? firstCardRef : undefined
                    }
                    label={season.label}
                    selected={season.selected}
                    hasTVPreferredFocus={index === initialSelectedIndex}
                    onPress={() => handleSelect(season.value)}
                    width={180}
                    height={85}
                  />
                ))}
              </ScrollView>
            )}

            {isReady && (
              <View style={styles.cancelButtonContainer}>
                <TVCancelButton
                  onPress={handleCancel}
                  label={t("common.cancel")}
                />
              </View>
            )}
          </TVFocusGuideView>
        </BlurView>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  ...tvSheetStyles,
  content: {
    paddingTop: 24,
    paddingBottom: 50,
    overflow: "visible",
  },
  title: {
    fontWeight: "500",
    color: "rgba(255,255,255,0.6)",
    marginBottom: 16,
    paddingHorizontal: 48,
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  scrollView: {
    overflow: "visible",
  },
  scrollContent: {
    paddingHorizontal: 48,
    paddingVertical: 20,
    gap: 12,
  },
  cancelButtonContainer: {
    marginTop: 16,
    paddingHorizontal: 48,
    alignItems: "flex-start",
  },
});
