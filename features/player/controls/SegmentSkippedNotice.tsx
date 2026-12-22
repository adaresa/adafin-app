import { BlurView } from "expo-blur";
import type { FC } from "react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Platform, StyleSheet } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { Text } from "@/components/common/Text";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { useControlsSafeAreaInsets } from "@/hooks/useControlsSafeAreaInsets";
import type { SegmentType } from "@/hooks/useSegmentSkipper";
import { SEGMENT_SKIPPED_KEY } from "@/utils/segments";

interface Props {
  segment: SegmentType | null;
  /** The height of the controls above it, while they show. */
  topOffset?: number;
}

const ANIM_DURATION = 200;
// At the top: the bottom holds the title and the skip pill.
const TOP_OFFSET = 16;

/** "Intro skipped", briefly: a silent auto-skip reads as the video jumping. */
export const SegmentSkippedNotice: FC<Props> = ({ segment, topOffset = 0 }) => {
  const { t } = useTranslation();
  const insets = useControlsSafeAreaInsets();
  const typography = useScaledTVTypography();
  const opacity = useSharedValue(0);
  // Kept for the fade-out, which outlives `segment`.
  const lastLabel = useRef("");

  const label = segment ? t(SEGMENT_SKIPPED_KEY[segment]) : lastLabel.current;

  // In an effect: a discarded render must not write it.
  useEffect(() => {
    if (segment) lastLabel.current = t(SEGMENT_SKIPPED_KEY[segment]);
  }, [segment, t]);

  useEffect(() => {
    opacity.value = withTiming(segment ? 1 : 0, {
      duration: ANIM_DURATION,
      easing: Easing.out(Easing.quad),
    });
  }, [segment, opacity]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  if (!segment && opacity.value === 0) return null;

  return (
    <Animated.View
      pointerEvents='none'
      style={[
        styles.container,
        { top: Math.max(insets.top, topOffset) + TOP_OFFSET },
        animatedStyle,
      ]}
    >
      {Platform.isTV ? (
        <BlurView intensity={80} tint='dark' style={[styles.pill, styles.blur]}>
          <Text style={[styles.label, { fontSize: typography.callout }]}>
            {label}
          </Text>
        </BlurView>
      ) : (
        <Text style={[styles.label, styles.pill, styles.phonePadding]}>
          {label}
        </Text>
      )}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 15,
  },
  pill: {
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: Platform.isTV ? "transparent" : "rgba(0,0,0,0.6)",
  },
  blur: {
    paddingHorizontal: 24,
    paddingVertical: 14,
  },
  phonePadding: {
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  label: {
    color: "#FFFFFF",
    fontWeight: "500",
  },
});
