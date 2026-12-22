import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tide } from "../colors";
import { PRESS_SCALE_SMALL } from "../motion";
import { layout, radii, sizes } from "../space";
import { AdafinMark } from "./AdafinMark";
import { GlassPanel } from "./GlassPanel";
import { usePressFeedback } from "./PressableScale";
import { TideText } from "./TideText";

const BOTTOM_GAP = 6;
/** A disc is the touch target. */
export const TAB_HEADER_DISC = sizes.minTarget;
const DISC_GAP = 10;
/** The mark stands where the title would, at about its cap height. */
const MARK_SIZE = 30;
/** How far a title too wide for its row may shrink before it is cut. */
const MIN_TITLE_SCALE = 0.5;

export interface TabHeaderProps {
  /** The tab's title; without one, the Adafin mark (Home). */
  title?: string;
  /** Discs, right-aligned in the order given. */
  trailing?: ReactNode;
  /** Over a hero's artwork: the title gets a soft shadow. */
  overArtwork?: boolean;
  /** Off for a gallery card that is not at the top of the screen. */
  safeAreaTop?: boolean;
}

/**
 * The one top of every tab root: the serif title (or the mark) and the round
 * buttons on one row, at the same offset and margins on every tab.
 */
export function TabHeader({
  title,
  trailing,
  overArtwork = false,
  safeAreaTop = true,
}: TabHeaderProps) {
  const insets = useSafeAreaInsets();
  return (
    <View
      // The row starts at the status bar's edge, as a navigation bar's does, so
      // its discs centre where iOS centres bar items (Search's account on iOS 26).
      style={[styles.bar, { paddingTop: safeAreaTop ? insets.top : 0 }]}
      pointerEvents='box-none'
    >
      {/* Nothing here takes a press, so a swipe that starts on it reaches what is under the header. */}
      <View style={styles.lead} pointerEvents='none'>
        {title ? (
          <TideText
            variant='largeTitle'
            accessibilityRole='header'
            numberOfLines={1}
            // At the largest text sizes "Downloads" gets smaller, not cut.
            adjustsFontSizeToFit
            minimumFontScale={MIN_TITLE_SCALE}
            style={overArtwork && styles.shadow}
          >
            {title}
          </TideText>
        ) : (
          <AdafinMark
            size={MARK_SIZE}
            color={tide.text}
            accessibilityLabel='Adafin'
          />
        )}
      </View>
      {trailing ? (
        <View style={styles.trailing} pointerEvents='box-none'>
          {trailing}
        </View>
      ) : null}
    </View>
  );
}

/**
 * A round glass disc around a header button. The button inside keeps its
 * press handling; a 24 pt glyph with its 10 pt hit slop fills the disc.
 */
export function HeaderDisc({ children }: { children: ReactNode }) {
  // The button inside takes the press; the disc only watches the touch, so it
  // gives under the finger like every other round control.
  const feedback = usePressFeedback(PRESS_SCALE_SMALL);
  return (
    <Animated.View
      style={[styles.disc, feedback.style]}
      onTouchStart={feedback.pressIn}
      onTouchEnd={feedback.pressOut}
      onTouchCancel={feedback.pressOut}
    >
      <GlassPanel radius={radii.capsule} style={StyleSheet.absoluteFill} />
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: layout.screenMargin,
    paddingBottom: BOTTOM_GAP,
  },
  // As tall as a disc, so the title centres on the buttons with or without them.
  lead: {
    flexShrink: 1,
    minHeight: TAB_HEADER_DISC,
    justifyContent: "center",
  },
  // Keeps the title readable on a light cover.
  shadow: {
    textShadowColor: "rgba(0, 0, 0, 0.55)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 8,
  },
  trailing: { flexDirection: "row", alignItems: "center", gap: DISC_GAP },
  disc: {
    width: TAB_HEADER_DISC,
    height: TAB_HEADER_DISC,
    alignItems: "center",
    justifyContent: "center",
  },
});
