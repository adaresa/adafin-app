import { useEffect, useState } from "react";
import {
  type LayoutChangeEvent,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  runOnUI,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { duration, STAGGER_MS } from "../motion";
import { useReduceMotion } from "../useReduceMotion";
import { TideText, type TideTextProps } from "./TideText";

/** How far a letter travels, in points. */
const ROLL_DISTANCE = 11;
/** One letter's own move. */
const LETTER_MS = duration.base;
/** The last letter starts no later than this after the first, however long the text. */
const MAX_SPREAD_MS = 200;
/** The new letters wait this long, so the old ones are on their way out first. */
const ARRIVAL_DELAY_MS = 90;

/** How many letters two texts share from their start: those stay where they are. */
export const sharedStart = (a: string, b: string): number => {
  const from = Array.from(a);
  const to = Array.from(b);
  let same = 0;
  while (same < from.length && same < to.length && from[same] === to[same]) {
    same += 1;
  }
  return same;
};

/** The time between one letter's start and the next, for `count` letters. */
export const rollStep = (count: number): number =>
  Math.min(STAGGER_MS, MAX_SPREAD_MS / Math.max(count - 1, 1));

/** How long a roll of `count` letters takes, from the first leaving to the last landed. */
export const rollDuration = (count: number): number =>
  ARRIVAL_DELAY_MS + LETTER_MS + rollStep(count) * Math.max(count - 1, 0);

/**
 * Where a letter is in its own move, 0 to 1, `elapsed` ms into the roll:
 * letters start one after another and each takes `LETTER_MS`.
 */
export const rollLetterProgress = (
  elapsed: number,
  index: number,
  step: number,
  delay: number,
): number => {
  "worklet";
  const local = (elapsed - delay - index * step) / LETTER_MS;
  return Math.min(Math.max(local, 0), 1);
};

interface Roll {
  /** 1 while the letters are on screen in place of the text, else 0. */
  active: SharedValue<number>;
  /** 0 to 1 over `total` ms. */
  progress: SharedValue<number>;
  total: number;
  step: number;
  direction: 1 | -1;
}

function Letter({
  char,
  index,
  roll,
  leaving,
  textProps,
}: {
  char: string;
  /** Its place among the letters that move; below zero for one that stays. */
  index: number;
  roll: Roll;
  leaving: boolean;
  textProps: Pick<TideTextProps, "variant" | "color">;
}) {
  const { progress, total, step, direction } = roll;
  const style = useAnimatedStyle(() => {
    // A letter that stays names its transform too: one left out of a style
    // keeps the last value it had.
    if (index < 0) {
      return { opacity: leaving ? 0 : 1, transform: [{ translateY: 0 }] };
    }
    const elapsed = progress.value * total;
    if (leaving) {
      const local = rollLetterProgress(elapsed, index, step, 0);
      return {
        opacity: 1 - local,
        transform: [
          {
            translateY:
              -direction * ROLL_DISTANCE * Easing.in(Easing.quad)(local),
          },
        ],
      };
    }
    const local = rollLetterProgress(elapsed, index, step, ARRIVAL_DELAY_MS);
    return {
      opacity: local,
      transform: [
        {
          // A small overshoot as it lands.
          translateY:
            direction *
            ROLL_DISTANCE *
            (1 - Easing.out(Easing.back(1.7))(local)),
        },
      ],
    };
  });
  return (
    <Animated.View style={style}>
      <TideText {...textProps}>{char === " " ? " " : char}</TideText>
    </Animated.View>
  );
}

/**
 * A text as one view per letter. Letters set apart lose their kerning and
 * come out a little wider, so the row is scaled back to the text's own width.
 */
function Letters({
  text,
  stays,
  roll,
  leaving,
  width,
  textProps,
}: {
  text: string;
  stays: number;
  roll: Roll;
  leaving: boolean;
  /** The same text's width as one piece, once known. */
  width: number | undefined;
  textProps: Pick<TideTextProps, "variant" | "color">;
}) {
  const [rowWidth, setRowWidth] = useState<number>();
  const scale = width && rowWidth ? width / rowWidth : 1;
  const { active } = roll;
  const shown = useAnimatedStyle(() => ({ opacity: active.value }));
  return (
    <Animated.View
      style={[styles.letters, { transform: [{ scaleX: scale }] }, shown]}
      pointerEvents='none'
      onLayout={(event: LayoutChangeEvent) =>
        setRowWidth(event.nativeEvent.layout.width)
      }
    >
      {Array.from(text).map((char, index) => (
        <Letter
          key={`${index}:${char}`}
          char={char}
          index={index - stays}
          roll={roll}
          leaving={leaving}
          textProps={textProps}
        />
      ))}
    </Animated.View>
  );
}

export interface RollingTextProps
  extends Pick<TideTextProps, "variant" | "color"> {
  text: string;
  /** Which way a change rolls: 1 has the new letters come up from below. */
  direction?: 1 | -1;
  style?: StyleProp<ViewStyle>;
}

interface Shown {
  text: string;
  /** The text it replaced: its letters stay laid out, so going back costs nothing. */
  before: string | null;
  /** Counts the rolls, so each starts once its letters are in place. */
  rolls: number;
}

/**
 * One line of text whose changes roll: from where the old and new text part
 * ways, the old letters leave one after another and the new ones land in
 * their place. For a label that names a setting's state, next to the control
 * that changes it. Under Reduce Motion the text just changes. It is hidden
 * from screen readers: the control beside it carries the label.
 */
export function RollingText({
  text,
  direction = 1,
  style,
  ...textProps
}: RollingTextProps) {
  const reduceMotion = useReduceMotion();
  const [shown, setShown] = useState<Shown>({
    text,
    before: null,
    rolls: 0,
  });
  const [widths, setWidths] = useState<Record<string, number>>({});
  const active = useSharedValue(0);
  const progress = useSharedValue(0);

  const stays = shown.before ? sharedStart(shown.before, shown.text) : 0;
  const moving = Math.max(
    Array.from(shown.text).length - stays,
    shown.before ? Array.from(shown.before).length - stays : 0,
  );
  const total = rollDuration(moving);
  const roll: Roll = {
    active,
    progress,
    total,
    step: rollStep(moving),
    direction,
  };

  useEffect(() => {
    if (text === shown.text) return;
    setShown({
      text,
      before: reduceMotion ? null : shown.text,
      rolls: reduceMotion ? shown.rolls : shown.rolls + 1,
    });
  }, [text, shown, reduceMotion]);

  // A roll starts once its letters are laid out, and the swap between the
  // text and its letters happens on the UI thread with the roll's first and
  // last frame, so neither end can flicker.
  const rolls = shown.rolls;
  useEffect(() => {
    if (rolls === 0 || reduceMotion) return;
    runOnUI(() => {
      progress.value = 0;
      active.value = 1;
      progress.value = withTiming(
        1,
        { duration: total, easing: Easing.linear },
        (finished) => {
          if (finished) active.value = 0;
        },
      );
    })();
  }, [rolls, total, reduceMotion, active, progress]);

  useEffect(() => {
    if (!reduceMotion) return;
    cancelAnimation(progress);
    active.value = 0;
  }, [reduceMotion, active, progress]);

  const whole = useAnimatedStyle(() => ({ opacity: 1 - active.value }));
  const rows = reduceMotion
    ? []
    : [shown.before, shown.text].filter((row): row is string => row !== null);
  return (
    <View
      style={style}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      {/* At rest it is one text, with its own kerning; it also holds the line's size. */}
      <Animated.View style={[styles.whole, whole]}>
        <TideText
          {...textProps}
          numberOfLines={1}
          onLayout={(event: LayoutChangeEvent) => {
            const measured = event.nativeEvent.layout.width;
            setWidths((known) =>
              known[shown.text] === measured
                ? known
                : { ...known, [shown.text]: measured },
            );
          }}
        >
          {shown.text}
        </TideText>
      </Animated.View>
      {/* Kept laid out at rest, so a roll starts from letters already in place. */}
      {rows.map((row) => (
        <Letters
          key={row}
          text={row}
          stays={stays}
          roll={roll}
          leaving={row !== shown.text}
          width={widths[row]}
          textProps={textProps}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  whole: { alignSelf: "flex-start" },
  letters: {
    position: "absolute",
    left: 0,
    top: 0,
    flexDirection: "row",
    transformOrigin: "left center",
  },
});
