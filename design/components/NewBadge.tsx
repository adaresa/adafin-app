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
import { radii } from "../space";
import { FIXED_SHAPE_MAX_FONT_SCALE } from "../type";
import { useReduceMotion } from "../useReduceMotion";
import { useEntranceSettled } from "./Entrance";
import { TideText } from "./TideText";

// Badges already shown this session, by item and label. A badge pops the first
// time it is seen (the first load, a new chapter, a card first scrolled to),
// and is simply there when the same card shows again: a tab switch, a refetch,
// a row scrolled back, a second row with the same title.
const shown = new Set<string>();

/** Forgets every badge shown, for tests. */
export const resetShownBadges = () => shown.clear();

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
  const [popsAtMount] = useState(() => !shown.has(key));
  // The first frame already holds the pop's start, so the badge never flashes
  // in at full size first.
  const scale = useSharedValue(
    popsAtMount && !reduceMotion ? BADGE_POP_FROM : 1,
  );
  const opacity = useSharedValue(popsAtMount ? 0 : 1);
  const mounted = useRef(false);

  useEffect(() => {
    const first = !mounted.current;
    mounted.current = true;
    if (first ? !popsAtMount : shown.has(key)) return;
    shown.add(key);
    // Inside a card that is arriving, the badge lands once the card has.
    const delay = first ? settled : 0;
    if (!first) {
      // A new label on a badge already up (2 new, then 3).
      scale.value = reduceMotion ? 1 : BADGE_POP_FROM;
      opacity.value = 0;
    }
    scale.value = withDelay(delay, withSpring(1, spring.pop));
    opacity.value = withDelay(
      delay,
      withTiming(1, { duration: duration.fast }),
    );
  }, [key, popsAtMount, reduceMotion, settled, scale, opacity]);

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
