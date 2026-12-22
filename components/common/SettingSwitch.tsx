import type React from "react";
import { useEffect } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  type SwitchProps,
} from "react-native";
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { tide } from "@/design/colors";
import { duration, easing } from "@/design/motion";
import { useReduceMotion } from "@/design/useReduceMotion";

/** Android's track, near the iPhone's 51 by 31. */
const TRACK_WIDTH = 48;
const TRACK_HEIGHT = 28;
const THUMB = 22;
const INSET = (TRACK_HEIGHT - THUMB) / 2;
const TRAVEL = TRACK_WIDTH - THUMB - INSET * 2;

const LOOK = {
  // An iPhone's own "off" is `switchOff` already; under it, ours doubled the grey.
  trackColor: {
    true: tide.accent,
    ...(Platform.OS === "ios" ? {} : { false: tide.switchOff }),
  },
  // Light when on too, not `onAccent`: a dark thumb reads as another control.
  thumbColor: tide.text,
} as const;

/**
 * Android's own switch has a track barely longer than its thumb, so on and off
 * differ by a sliver of colour. This one is drawn like the iPhone's. It shows
 * `value` and nothing else: a change that is refused leaves it where it was.
 */
function DrawnSwitch({
  value = false,
  disabled = false,
  onValueChange,
  testID,
  accessibilityLabel,
  accessibilityHint,
  style,
}: SwitchProps) {
  const reduceMotion = useReduceMotion();
  const on = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    const to = value ? 1 : 0;
    on.value = reduceMotion
      ? to
      : withTiming(to, { duration: duration.fast, easing: easing.standard });
  }, [value, reduceMotion, on]);

  const track = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      on.value,
      [0, 1],
      [tide.switchOff, tide.accent],
    ),
  }));
  const thumb = useAnimatedStyle(() => ({
    transform: [{ translateX: on.value * TRAVEL }],
  }));

  return (
    <Pressable
      testID={testID}
      disabled={disabled ?? false}
      onPress={() => void onValueChange?.(!value)}
      hitSlop={10}
      accessibilityRole='switch'
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{
        checked: value ?? false,
        disabled: disabled ?? false,
      }}
      style={style}
    >
      <Animated.View style={[styles.track, track, disabled && styles.disabled]}>
        <Animated.View style={[styles.thumb, thumb]} />
      </Animated.View>
    </Pressable>
  );
}

/** Every switch of the app: the system's on an iPhone, the same shape on Android. */
export const SettingSwitch: React.FC<SwitchProps> = (props) =>
  Platform.OS === "android" && !Platform.isTV ? (
    <DrawnSwitch {...props} />
  ) : (
    // On its own an iPhone's switch sits at the top of a row.
    <Switch {...LOOK} {...props} style={[styles.system, props.style]} />
  );

const styles = StyleSheet.create({
  track: {
    width: TRACK_WIDTH,
    height: TRACK_HEIGHT,
    borderRadius: TRACK_HEIGHT / 2,
    padding: INSET,
  },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    backgroundColor: tide.text,
  },
  disabled: { opacity: 0.5 },
  system: { alignSelf: "center" },
});
