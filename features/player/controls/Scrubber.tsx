import { type FC, type ReactNode, useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { type LayoutChangeEvent, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { ChapterTicks } from "@/components/chapters/ChapterTicks";
import { tide, withAlpha } from "@/design/colors";
import { duration } from "@/design/motion";
import { useReduceMotion } from "@/design/useReduceMotion";
import { type ChapterMarker, formatChapterTime } from "@/utils/chapters";
import { SCRUBBER } from "./constants";

/** Where a touch at `x` lands on a track of `width`, in milliseconds. */
export const positionAt = (x: number, width: number, max: number): number => {
  "worklet";
  if (width <= 0 || max <= 0) return 0;
  return Math.min(1, Math.max(0, x / width)) * max;
};

/** How far a preview of `size`, centered on the knob, sits from the left without leaving the track. */
export const previewOffset = (
  x: number,
  width: number,
  size: number,
): number => {
  "worklet";
  return Math.max(0, Math.min(width - size, x - size / 2));
};

interface ScrubberProps {
  progress: SharedValue<number>;
  cacheProgress: SharedValue<number>;
  max: SharedValue<number>;
  markers: ChapterMarker[];
  /** For a screen reader, which cannot read a shared value. */
  positionMs: number;
  durationMs: number;
  onStart: () => void;
  /** At the start, and then once for every second passed. */
  onChange: (positionMs: number) => void;
  onComplete: (positionMs: number) => void;
  /** The system took the touch: back to where the video was. */
  onCancel: () => void;
  onStep: (positionMs: number) => void;
  /** Drawn above the knob while scrubbing. */
  preview: ReactNode;
}

export const Scrubber: FC<ScrubberProps> = ({
  progress,
  cacheProgress,
  max,
  markers,
  positionMs,
  durationMs,
  onStart,
  onChange,
  onComplete,
  onCancel,
  onStep,
  preview,
}) => {
  const { t } = useTranslation();
  const reduceMotion = useReduceMotion();
  const width = useSharedValue(0);
  const scrub = useSharedValue(0);
  const shownSecond = useSharedValue(-1);
  const active = useSharedValue(false);
  const grown = useSharedValue(0);
  const [laidOut, setLaidOut] = useState(false);

  const onLayout = useCallback(
    (event: LayoutChangeEvent) => {
      width.value = event.nativeEvent.layout.width;
      setLaidOut(true);
    },
    [width],
  );

  const gesture = useMemo(() => {
    const move = (x: number) => {
      "worklet";
      scrub.value = positionAt(x, width.value, max.value);
      const second = Math.floor(scrub.value / 1000);
      if (second === shownSecond.value) return;
      shownSecond.value = second;
      runOnJS(onChange)(scrub.value);
    };
    const grow = (to: number) => {
      "worklet";
      grown.value = reduceMotion
        ? to
        : withTiming(to, { duration: duration.fast });
    };
    const pan = Gesture.Pan()
      // From the first movement.
      .minDistance(0)
      .onStart((event) => {
        active.value = true;
        shownSecond.value = -1;
        grow(1);
        runOnJS(onStart)();
        move(event.x);
      })
      .onUpdate((event) => {
        move(event.x);
      })
      .onEnd(() => {
        // Here, not in the handler on the JS thread: the knob would jump
        // back to the old position for a frame.
        progress.value = scrub.value;
        runOnJS(onComplete)(scrub.value);
      })
      .onFinalize((_event, success) => {
        if (!active.value) return;
        active.value = false;
        grow(0);
        if (!success) runOnJS(onCancel)();
      });
    // A pan never starts for a finger that does not move.
    const tap = Gesture.Tap()
      .maxDuration(SCRUBBER.TAP_MS)
      .onEnd((event, success) => {
        if (!success) return;
        const target = positionAt(event.x, width.value, max.value);
        progress.value = target;
        runOnJS(onStep)(target);
      });
    return Gesture.Race(pan, tap);
  }, [
    active,
    grown,
    max,
    onCancel,
    onChange,
    onComplete,
    onStart,
    onStep,
    progress,
    reduceMotion,
    scrub,
    shownSecond,
    width,
  ]);

  const knobX = () => {
    "worklet";
    if (max.value <= 0) return 0;
    const at = active.value ? scrub.value : progress.value;
    return Math.min(1, Math.max(0, at / max.value)) * width.value;
  };

  const trackStyle = useAnimatedStyle(() => ({
    height:
      SCRUBBER.TRACK + (SCRUBBER.TRACK_ACTIVE - SCRUBBER.TRACK) * grown.value,
  }));
  const fillStyle = useAnimatedStyle(() => ({ width: knobX() }));
  const bufferStyle = useAnimatedStyle(() => ({
    width:
      max.value > 0
        ? Math.min(1, Math.max(0, cacheProgress.value / max.value)) *
          width.value
        : 0,
  }));
  const knobStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: knobX() - SCRUBBER.KNOB_ACTIVE / 2 },
      {
        scale:
          (SCRUBBER.KNOB +
            (SCRUBBER.KNOB_ACTIVE - SCRUBBER.KNOB) * grown.value) /
          SCRUBBER.KNOB_ACTIVE,
      },
    ],
  }));
  const previewStyle = useAnimatedStyle(() => ({
    opacity: grown.value,
    transform: [
      {
        translateX: previewOffset(knobX(), width.value, SCRUBBER.PREVIEW_WIDTH),
      },
    ],
  }));

  const step = (by: number) =>
    onStep(Math.min(durationMs, Math.max(0, positionMs + by)));

  return (
    <GestureDetector gesture={gesture}>
      <View
        style={styles.target}
        onLayout={onLayout}
        accessible
        accessibilityRole='adjustable'
        accessibilityLabel={t("player.position")}
        accessibilityValue={{
          text: t("player.position_of", {
            position: formatChapterTime(positionMs),
            duration: formatChapterTime(durationMs),
          }),
        }}
        accessibilityActions={[{ name: "decrement" }, { name: "increment" }]}
        onAccessibilityAction={({ nativeEvent }) =>
          step(
            nativeEvent.actionName === "increment"
              ? SCRUBBER.STEP_MS
              : -SCRUBBER.STEP_MS,
          )
        }
      >
        <Animated.View style={[styles.track, trackStyle]}>
          <Animated.View style={[styles.buffer, bufferStyle]} />
          <Animated.View style={[styles.fill, fillStyle]} />
          <ChapterTicks markers={markers} height={SCRUBBER.TRACK_ACTIVE} />
        </Animated.View>
        {laidOut ? (
          <Animated.View
            pointerEvents='none'
            style={[styles.knob, knobStyle]}
          />
        ) : null}
        <Animated.View
          pointerEvents='none'
          style={[styles.preview, previewStyle]}
        >
          {preview}
        </Animated.View>
      </View>
    </GestureDetector>
  );
};

const styles = StyleSheet.create({
  target: { height: SCRUBBER.TARGET, justifyContent: "center" },
  track: {
    borderRadius: SCRUBBER.TRACK_ACTIVE / 2,
    overflow: "hidden",
    backgroundColor: tide.trackOnImage,
  },
  buffer: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: withAlpha(tide.text, 0.3),
  },
  fill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: tide.accent,
  },
  knob: {
    position: "absolute",
    left: 0,
    width: SCRUBBER.KNOB_ACTIVE,
    height: SCRUBBER.KNOB_ACTIVE,
    borderRadius: SCRUBBER.KNOB_ACTIVE / 2,
    backgroundColor: tide.text,
  },
  preview: {
    position: "absolute",
    left: 0,
    bottom: SCRUBBER.TARGET - 6,
  },
});
