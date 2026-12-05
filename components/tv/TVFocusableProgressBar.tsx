import React from "react";
import {
  Animated,
  Pressable,
  StyleSheet,
  View,
  type ViewInstance,
  type ViewStyle,
} from "react-native";
import type { SharedValue } from "react-native-reanimated";
import ReanimatedModule, { useAnimatedStyle } from "react-native-reanimated";
import { scaleSize } from "@/utils/scaleSize";
import { useTVFocusAnimation } from "./hooks/useTVFocusAnimation";

const ReanimatedView = ReanimatedModule.View;

export interface TVFocusableProgressBarProps {
  progress: SharedValue<number>;
  max: SharedValue<number>;
  cacheProgress?: SharedValue<number>;
  chapterPositions?: number[];
  onFocus?: () => void;
  onBlur?: () => void;
  refSetter?: (ref: ViewInstance | null) => void;
  disabled?: boolean;
  hasTVPreferredFocus?: boolean;
  /** Off while the controls are hidden, so focus can't strand on the invisible bar. */
  focusable?: boolean;
  style?: ViewStyle;
}

const PROGRESS_BAR_HEIGHT = scaleSize(14);

export const TVFocusableProgressBar: React.FC<TVFocusableProgressBarProps> =
  React.memo(
    ({
      progress,
      max,
      cacheProgress,
      chapterPositions = [],
      onFocus,
      onBlur,
      refSetter,
      disabled = false,
      hasTVPreferredFocus = false,
      focusable = true,
      style,
    }) => {
      const { focused, handleFocus, handleBlur, animatedStyle } =
        useTVFocusAnimation({
          scaleAmount: 1.02,
          duration: 120,
          onFocus,
          onBlur,
        });

      const progressFillStyle = useAnimatedStyle(() => ({
        width: `${max.value > 0 ? (progress.value / max.value) * 100 : 0}%`,
      }));

      const cacheProgressStyle = useAnimatedStyle(() => ({
        width: `${max.value > 0 && cacheProgress ? (cacheProgress.value / max.value) * 100 : 0}%`,
      }));

      return (
        <Pressable
          ref={refSetter}
          onFocus={handleFocus}
          onBlur={handleBlur}
          disabled={disabled}
          focusable={focusable && !disabled}
          hasTVPreferredFocus={hasTVPreferredFocus && !disabled && focusable}
          style={[styles.pressableContainer, style]}
        >
          <Animated.View
            style={[
              styles.animatedContainer,
              animatedStyle,
              focused && styles.animatedContainerFocused,
            ]}
          >
            <View style={styles.progressTrackWrapper}>
              <View
                style={[
                  styles.progressTrack,
                  focused && styles.progressTrackFocused,
                ]}
              >
                {cacheProgress && (
                  <ReanimatedView
                    style={[styles.cacheProgress, cacheProgressStyle]}
                  />
                )}
                <ReanimatedView
                  style={[styles.progressFill, progressFillStyle]}
                />
              </View>
              {chapterPositions.length > 0 && (
                <View
                  style={styles.chapterMarkersContainer}
                  pointerEvents='none'
                >
                  {chapterPositions.map((position, index) => (
                    <View
                      key={`chapter-marker-${index}`}
                      style={[styles.chapterMarker, { left: `${position}%` }]}
                    />
                  ))}
                </View>
              )}
            </View>
          </Animated.View>
        </Pressable>
      );
    },
  );

const styles = StyleSheet.create({
  pressableContainer: {
    // Add padding for focus scale animation to not clip
    paddingVertical: scaleSize(8),
    paddingHorizontal: scaleSize(4),
  },
  animatedContainer: {
    height: PROGRESS_BAR_HEIGHT + scaleSize(8),
    justifyContent: "center",
    borderRadius: scaleSize(12),
    paddingHorizontal: scaleSize(4),
  },
  animatedContainerFocused: {
    shadowColor: "#fff",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.5,
    shadowRadius: scaleSize(12),
  },
  progressTrackWrapper: {
    position: "relative",
    height: PROGRESS_BAR_HEIGHT,
  },
  progressTrack: {
    height: PROGRESS_BAR_HEIGHT,
    backgroundColor: "rgba(255,255,255,0.2)",
    borderRadius: scaleSize(8),
    overflow: "hidden",
  },
  progressTrackFocused: {
    backgroundColor: "rgba(255,255,255,0.35)",
  },
  cacheProgress: {
    position: "absolute",
    top: 0,
    left: 0,
    height: "100%",
    backgroundColor: "rgba(255,255,255,0.3)",
    borderRadius: scaleSize(8),
  },
  progressFill: {
    position: "absolute",
    top: 0,
    left: 0,
    height: "100%",
    backgroundColor: "#fff",
    borderRadius: scaleSize(8),
  },
  chapterMarkersContainer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  chapterMarker: {
    position: "absolute",
    width: scaleSize(2),
    height: PROGRESS_BAR_HEIGHT + scaleSize(5),
    bottom: 0,
    backgroundColor: "rgba(255, 255, 255, 0.6)",
    borderRadius: scaleSize(1),
    transform: [{ translateX: -scaleSize(1) }],
  },
});
