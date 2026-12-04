import type { ComponentProps, FC, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedStyle,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/common/Text";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { formatTimeString } from "@/utils/time";
import { TVTrickplayBubblePositioned } from "../TVTrickplayBubble";

const TV_SEEKBAR_HEIGHT = 14;

const finishTime = (remainingMs: number) =>
  new Date(Date.now() + remainingMs).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

/** Elapsed on the left; remaining and the clock time it ends at on the right (not for live TV). */
export const TVTimeRow: FC<{
  currentTime: number;
  remainingTime: number;
  isLiveTV: boolean;
}> = ({ currentTime, remainingTime, isLiveTV }) => {
  const typography = useScaledTVTypography();
  const { t } = useTranslation();
  return (
    <View style={styles.timeContainer}>
      <Text style={[styles.timeText, { fontSize: typography.body }]}>
        {formatTimeString(currentTime, "ms")}
      </Text>
      {!isLiveTV && (
        <View style={styles.timeRight}>
          <Text style={[styles.timeText, { fontSize: typography.body }]}>
            -{formatTimeString(remainingTime, "ms")}
          </Text>
          <Text style={[styles.endsAtText, { fontSize: typography.callout }]}>
            {t("player.ends_at", { time: finishTime(remainingTime) })}
          </Text>
        </View>
      )}
    </View>
  );
};

/** The bottom block's padding, shared by the controls and the minimal bar so they line up. */
export const TVBottomInner: FC<{
  children: ReactNode;
  onTouchStart?: () => void;
}> = ({ children, onTouchStart }) => {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.bottomInner,
        {
          paddingRight: Math.max(insets.right, 48),
          paddingLeft: Math.max(insets.left, 48),
          paddingBottom: Math.max(insets.bottom, 24),
        },
      ]}
      onTouchStart={onTouchStart}
    >
      {children}
    </View>
  );
};

export type TVSeekBubbleProps = ComponentProps<
  typeof TVTrickplayBubblePositioned
>;

export const TVSeekBubble: FC<TVSeekBubbleProps> = (props) => (
  <View style={styles.trickplayBubbleContainer}>
    <TVTrickplayBubblePositioned {...props} />
  </View>
);

interface Props {
  visible: boolean;
  showControls: boolean;
  animatedStyle: ReturnType<typeof useAnimatedStyle>;
  bubble: TVSeekBubbleProps;
  cacheProgress: SharedValue<number>;
  chapterPositions: number[];
  /** The same TVTimeRow the controls show. */
  timeRow: ReactNode;
}

/**
 * Only the progress bar, for a D-pad seek while the controls are hidden. Laid
 * out as the full controls, and drawn as their focused bar (glow, scale).
 */
export const TVMinimalSeekBar: FC<Props> = ({
  visible,
  showControls,
  animatedStyle,
  bubble,
  cacheProgress,
  chapterPositions,
  timeRow,
}) => {
  const { progress, max } = bubble;
  const cacheStyle = useAnimatedStyle(() => ({
    width: `${max.value > 0 ? (cacheProgress.value / max.value) * 100 : 0}%`,
  }));
  const fillStyle = useAnimatedStyle(() => ({
    width: `${max.value > 0 ? (progress.value / max.value) * 100 : 0}%`,
  }));

  return (
    <Animated.View
      style={[styles.container, animatedStyle]}
      pointerEvents={visible && !showControls ? "auto" : "none"}
    >
      <TVBottomInner>
        <TVSeekBubble {...bubble} />
        <View style={styles.progressWrapper}>
          <View style={[styles.progressBarContainer, styles.progressGlow]}>
            <View style={styles.trackWrapper}>
              <View style={styles.progressTrack}>
                <Animated.View style={[styles.cacheProgress, cacheStyle]} />
                <Animated.View style={[styles.progressFill, fillStyle]} />
              </View>
              {chapterPositions.length > 0 && (
                <View style={styles.chapterMarkers} pointerEvents='none'>
                  {chapterPositions.map((position, index) => (
                    <View
                      key={`minimal-chapter-marker-${index}`}
                      style={[styles.chapterMarker, { left: `${position}%` }]}
                    />
                  ))}
                </View>
              )}
            </View>
          </View>
        </View>
        {timeRow}
      </TVBottomInner>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  bottomInner: {
    flexDirection: "column",
  },
  trickplayBubbleContainer: {
    position: "absolute",
    bottom: 250,
    left: 0,
    right: 0,
    zIndex: 20,
  },
  timeContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 12,
  },
  timeText: {
    color: "rgba(255,255,255,0.7)",
  },
  timeRight: {
    flexDirection: "column",
    alignItems: "flex-end",
  },
  endsAtText: {
    color: "rgba(255,255,255,0.5)",
    marginTop: 2,
  },
  container: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 5,
  },
  // TVFocusableProgressBar's padding, glow and scale when focused.
  progressWrapper: {
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  progressBarContainer: {
    height: TV_SEEKBAR_HEIGHT,
    justifyContent: "center",
    marginBottom: 8,
  },
  progressGlow: {
    shadowColor: "#fff",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
    transform: [{ scale: 1.02 }],
  },
  trackWrapper: {
    position: "relative",
    height: TV_SEEKBAR_HEIGHT,
  },
  progressTrack: {
    height: TV_SEEKBAR_HEIGHT,
    backgroundColor: "rgba(255,255,255,0.35)",
    borderRadius: 8,
    overflow: "hidden",
  },
  cacheProgress: {
    position: "absolute",
    top: 0,
    left: 0,
    height: "100%",
    backgroundColor: "rgba(255,255,255,0.3)",
    borderRadius: 8,
  },
  progressFill: {
    position: "absolute",
    top: 0,
    left: 0,
    height: "100%",
    backgroundColor: "#fff",
    borderRadius: 8,
  },
  chapterMarkers: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  chapterMarker: {
    position: "absolute",
    width: 2,
    height: TV_SEEKBAR_HEIGHT + 5,
    bottom: 0,
    backgroundColor: "rgba(255, 255, 255, 0.6)",
    borderRadius: 1,
    transform: [{ translateX: -1 }],
  },
});
