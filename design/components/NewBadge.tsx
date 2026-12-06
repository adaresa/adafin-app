import { useEffect, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { tide } from "../colors";
import { BADGE_POP_FROM, duration, spring } from "../motion";
import { shownBadges } from "../shownBadges";
import { radii } from "../space";
import { FIXED_SHAPE_MAX_FONT_SCALE } from "../type";
import { useReduceMotion } from "../useReduceMotion";
import { useEntranceSettled, useScreenFocused } from "./Entrance";
import { TideText } from "./TideText";

// A badge on a screen that is behind waits, hidden, until the screen is in
// front, and only then counts as shown.
const shown = shownBadges;

export interface NewBadgeProps {
  label: string;
  /** The item the badge belongs to. */
  id: string;
}

/** Its text is part of the card's label, so it is hidden from VoiceOver here. */
export function NewBadge({ label, id }: NewBadgeProps) {
  const key = `${id}\n${label}`;
  const reduceMotion = useReduceMotion();
  const settled = useEntranceSettled();
  const focused = useScreenFocused();
  const [popsAtMount] = useState(() => !shown.has(key));
  // The first frame already holds the pop's start, so the badge never flashes
  // in at full size first.
  const scale = useSharedValue(
    popsAtMount && !reduceMotion ? BADGE_POP_FROM : 1,
  );
  const opacity = useSharedValue(popsAtMount ? 0 : 1);
  // The key the badge last popped for (or showed still).
  const settledKey = useRef<string | null>(popsAtMount ? null : key);

  useEffect(() => {
    if (settledKey.current === key) return;
    if (settledKey.current !== null && shown.has(key)) {
      // Another badge for this item and label has popped meanwhile.
      settledKey.current = key;
      scale.value = 1;
      opacity.value = 1;
      return;
    }
    // Hidden until it is seen: the screen in front, the card around it arriving.
    if (!focused || settled === null) {
      if (settledKey.current !== null) {
        scale.value = reduceMotion ? 1 : BADGE_POP_FROM;
        opacity.value = 0;
      }
      return;
    }
    const changed = settledKey.current !== null;
    settledKey.current = key;
    shown.add(key);
    if (changed) {
      // A new label on a badge already up (2 new, then 3).
      scale.value = reduceMotion ? 1 : BADGE_POP_FROM;
      opacity.value = 0;
    }
    // Inside a card that is arriving, the badge lands once the card has.
    const delay = changed ? 0 : settled;
    scale.value = withDelay(delay, withSpring(1, spring.pop));
    opacity.value = withDelay(
      delay,
      withTiming(1, { duration: duration.fast }),
    );
  }, [key, focused, settled, reduceMotion, scale, opacity]);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View
      style={[styles.capsule, style]}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      <TideText
        variant='badge'
        color='onAccent'
        maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
        numberOfLines={1}
      >
        {label}
      </TideText>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  capsule: {
    alignSelf: "flex-start",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radii.capsule,
    backgroundColor: tide.accent,
  },
});
