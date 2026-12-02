import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet } from "react-native";
import Animated, {
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { clampFraction } from "@/adafin/media/cardModel";
import { tide } from "../colors";
import { useTideHaptic } from "../haptics";
import { duration, easing } from "../motion";
import { sizes } from "../space";
import {
  type DownloadStatus,
  downloadAccessibility,
} from "./downloadAccessibility";

export type { DownloadStatus } from "./downloadAccessibility";

const RING_RADIUS = 9.5;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
/** The dotted ring of a queued or waiting download. */
const DOTS = "2.2 3.2";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const COLORS: Record<DownloadStatus, string> = {
  none: tide.text2,
  queued: tide.text2,
  downloading: tide.accentText,
  done: tide.accentText,
  waitingForWifi: tide.waiting,
  paused: tide.text2,
  failed: tide.danger,
};

function ProgressRing({
  progress,
  color,
}: {
  progress: number;
  color: string;
}) {
  const reduceMotion = useReducedMotion();
  const value = clampFraction(progress);
  const fill = useSharedValue(value);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    // Download rings tween (brief §5.4), but never under Reduce Motion.
    fill.value = reduceMotion
      ? value
      : withTiming(value, { duration: duration.fast, easing: easing.standard });
  }, [value, reduceMotion, fill]);

  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: RING_LENGTH * (1 - fill.value),
  }));

  return (
    <>
      <Circle
        cx={12}
        cy={12}
        r={RING_RADIUS}
        stroke={color}
        strokeOpacity={0.22}
        strokeWidth={2}
      />
      <AnimatedCircle
        cx={12}
        cy={12}
        r={RING_RADIUS}
        stroke={color}
        strokeWidth={2}
        strokeLinecap='round'
        strokeDasharray={`${RING_LENGTH} ${RING_LENGTH}`}
        animatedProps={animatedProps}
        transform='rotate(-90 12 12)'
      />
      <Rect x={9} y={9} width={6} height={6} rx={1.2} fill={color} />
    </>
  );
}

function Glyph({
  status,
  progress,
  color,
}: {
  status: DownloadStatus;
  progress: number;
  color: string;
}) {
  switch (status) {
    case "none":
      return (
        <>
          <Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={1.7} />
          <Path
            d='M12 7.5v8.5M8.3 12.6 12 16.3l3.7-3.7'
            stroke={color}
            strokeWidth={1.7}
            strokeLinecap='round'
            strokeLinejoin='round'
          />
        </>
      );
    case "queued":
      return (
        <Circle
          cx={12}
          cy={12}
          r={RING_RADIUS}
          stroke={color}
          strokeWidth={1.7}
          strokeDasharray={DOTS}
          strokeLinecap='round'
        />
      );
    case "downloading":
      return <ProgressRing progress={progress} color={color} />;
    case "done":
      return (
        <>
          <Circle cx={12} cy={12} r={RING_RADIUS} fill={color} />
          <Path
            d='m7.8 12.3 2.9 2.9 5.6-5.8'
            stroke={tide.bg}
            strokeWidth={2.1}
            strokeLinecap='round'
            strokeLinejoin='round'
          />
        </>
      );
    case "waitingForWifi":
      return (
        <>
          <Circle
            cx={12}
            cy={12}
            r={RING_RADIUS}
            stroke={color}
            strokeWidth={1.7}
            strokeDasharray={DOTS}
            strokeLinecap='round'
          />
          <Path
            d='M8 11a6 6 0 0 1 8 0M9.8 13.4a3.2 3.2 0 0 1 4.4 0'
            stroke={color}
            strokeWidth={1.7}
            strokeLinecap='round'
          />
          <Circle cx={12} cy={16} r={0.8} fill={color} />
        </>
      );
    case "paused":
      // A ring with resume's triangle: the download waits for a tap.
      return (
        <>
          <Circle
            cx={12}
            cy={12}
            r={RING_RADIUS}
            stroke={color}
            strokeWidth={1.7}
          />
          <Path d='M10.2 8.6v6.8l5.4-3.4z' fill={color} />
        </>
      );
    case "failed":
      return (
        <Path
          d='M19 12a7 7 0 1 1-2.1-5M19.5 4.5v4h-4'
          stroke={color}
          strokeWidth={1.8}
          strokeLinecap='round'
          strokeLinejoin='round'
        />
      );
  }
}

export interface DownloadControlProps {
  status: DownloadStatus;
  /** 0–1 while downloading. */
  progress?: number;
  /** Start, cancel, open or retry: the caller decides by state. */
  onPress?: () => void;
  /** The menu (remove, pause...). */
  onLongPress?: () => void;
  /**
   * What a tap does, for VoiceOver, where the caller's tap differs from the
   * state's usual one (Downloads pauses rather than cancels).
   */
  hint?: string;
}

/**
 * The one download control (design brief §4.5; mockup `dl()`): a 26 pt glyph
 * in a 44 pt target, the same on unit rows, detail actions and Downloads.
 * Starting a download plays the light haptic.
 */
export function DownloadControl({
  status,
  progress = 0,
  onPress,
  onLongPress,
  hint,
}: DownloadControlProps) {
  const { t } = useTranslation();
  const startHaptic = useTideHaptic("start");
  const color = COLORS[status];
  const a11y = downloadAccessibility(t, status, progress);

  return (
    <Pressable
      onPress={
        onPress
          ? () => {
              if (status === "none" || status === "failed") startHaptic();
              onPress();
            }
          : undefined
      }
      onLongPress={onLongPress}
      disabled={!onPress && !onLongPress}
      hitSlop={0}
      style={({ pressed }) => [styles.target, pressed && styles.pressed]}
      accessibilityRole='button'
      accessibilityLabel={a11y.label}
      accessibilityHint={hint ?? a11y.hint}
      accessibilityValue={a11y.value}
    >
      <Svg
        width={sizes.downloadGlyph}
        height={sizes.downloadGlyph}
        viewBox='0 0 24 24'
        fill='none'
      >
        <Glyph status={status} progress={progress} color={color} />
      </Svg>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  target: {
    width: sizes.minTarget,
    height: sizes.minTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.6 },
});
