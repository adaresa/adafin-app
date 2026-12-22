import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import Animated, {
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { clampFraction } from "@/utils/media/cardModel";
import { tide } from "../colors";
import { useTideHaptic } from "../haptics";
import { duration, easing, PRESS_SCALE_SMALL, popFrom } from "../motion";
import { sizes } from "../space";
import { useReduceMotion } from "../useReduceMotion";
import {
  type DownloadStatus,
  downloadAccessibility,
} from "./downloadAccessibility";
import { PressableScale } from "./PressableScale";
import { StateTransition } from "./StateTransition";

export type { DownloadStatus } from "./downloadAccessibility";

const RING_RADIUS = 9.5;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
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
  const reduceMotion = useReduceMotion();
  const value = clampFraction(progress);
  const fill = useSharedValue(value);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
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

/** How long a finished download's ring takes to close before it turns into the check. */
const FINISH_MS = duration.fast + 60;

/**
 * The state the glyph draws. A download that finishes while on screen first
 * fills its ring the rest of the way, then turns into the check: for that
 * moment the glyph still draws a full ring, while VoiceOver already hears
 * the real state.
 */
const useShownStatus = (
  status: DownloadStatus,
  progress: number,
): { status: DownloadStatus; progress: number } => {
  const reduceMotion = useReduceMotion();
  const [last, setLast] = useState(status);
  const [finishing, setFinishing] = useState(false);
  if (status !== last) {
    setLast(status);
    setFinishing(!reduceMotion && last === "downloading" && status === "done");
  }
  useEffect(() => {
    if (!finishing) return;
    const timer = setTimeout(() => setFinishing(false), FINISH_MS);
    return () => clearTimeout(timer);
  }, [finishing]);
  return finishing
    ? { status: "downloading", progress: 1 }
    : { status, progress };
};

/** An action cell's layout and its word, for a button that fills the cell. */
export interface ControlCell {
  word: ReactNode;
  style: StyleProp<ViewStyle>;
}

export interface DownloadControlProps {
  status: DownloadStatus;
  /** 0–1 while downloading. */
  progress?: number;
  onPress?: () => void;
  onLongPress?: () => void;
  /** For VoiceOver, where the caller's tap differs from the state's usual one. */
  hint?: string;
  /** Fills a detail page's action cell, its word pressable with the glyph. */
  cell?: ControlCell;
}

export function DownloadControl({
  status,
  progress = 0,
  onPress,
  onLongPress,
  hint,
  cell,
}: DownloadControlProps) {
  const { t } = useTranslation();
  const startHaptic = useTideHaptic("start");
  const shown = useShownStatus(status, progress);
  // In an action row the untouched glyph is as bright as the ones beside it: grey reads as disabled.
  const color =
    cell && shown.status === "none" ? tide.text : COLORS[shown.status];
  const a11y = downloadAccessibility(t, status, progress);
  // A new state pops in over the old; progress moves the ring only.
  const glyph = (
    <StateTransition
      stateKey={shown.status}
      popFrom={popFrom.glyph}
      // The label changing is not read unless the control has focus.
      announce={
        shown.status === "done" ? t("adafin.design.download_done") : undefined
      }
    >
      <Svg
        width={sizes.downloadGlyph}
        height={sizes.downloadGlyph}
        viewBox='0 0 24 24'
        fill='none'
      >
        <Glyph status={shown.status} progress={shown.progress} color={color} />
      </Svg>
    </StateTransition>
  );

  return (
    <PressableScale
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
      scale={PRESS_SCALE_SMALL}
      style={cell ? cell.style : styles.target}
      accessibilityRole='button'
      accessibilityLabel={a11y.label}
      accessibilityHint={hint ?? a11y.hint}
      accessibilityValue={a11y.value}
    >
      {cell ? (
        <>
          <View style={styles.target}>{glyph}</View>
          {cell.word}
        </>
      ) : (
        glyph
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  target: {
    width: sizes.minTarget,
    height: sizes.minTarget,
    alignItems: "center",
    justifyContent: "center",
  },
});
