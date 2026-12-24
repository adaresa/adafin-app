import { LinearGradient } from "expo-linear-gradient";
import { type ReactNode, useEffect, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tide, topScrim, withAlpha } from "@/design/colors";
import { TabHeader } from "@/design/components/TabHeader";
import { fontFamily, type } from "@/design/type";
import { AccountButton } from "./AccountButton";

// Android has no large title in its toolbar, so the title is set larger there.
const ANDROID_TITLE_SIZE = 26;

/**
 * A tab root's navigation title, which only the back button and pages that
 * copy its serif style show: the root itself draws `TabRootHeader`.
 */
export const tabRootHeaderOptions = {
  headerLargeTitle: Platform.OS === "ios",
  headerLargeTitleShadowVisible: false,
  headerLargeTitleStyle: {
    fontFamily: fontFamily.serif,
    fontSize: type.largeTitle.fontSize,
    fontWeight: "600" as const,
    color: tide.text,
  },
  headerTitleStyle: {
    fontFamily: fontFamily.serif,
    fontWeight: "600" as const,
    color: tide.text,
    ...(Platform.OS === "android" ? { fontSize: ANDROID_TITLE_SIZE } : {}),
  },
};

/** How far the page scrolls while the status bar's backdrop fades in. */
const STATUS_BACKDROP_FADE = 60;
/** The scroll over which a hero's header fades: it would meet the clock soon after. */
const HEADER_FADE = [6, 28];
/** Not quite 0: iOS stops drawing its glass inside a view that is fully clear. */
const HEADER_FADED = 0.01;
/** How far below the status bar a hero's backdrop runs out. */
const SOFT_END = 28;
const CLEAR = withAlpha(tide.bg, 0);

export interface TabRootHeaderProps {
  /** The tab's title; Home leaves it out for the Adafin mark. */
  title?: string;
  /** The screen's own discs (`HeaderDisc`), left of the account's. */
  actions?: ReactNode;
  /** Over a hero's artwork. */
  overArtwork?: boolean;
}

/**
 * The top of every phone tab root (Home, Watch, Read, Downloads, Search):
 * drawn by the page at the top of its scroll content, never a navigation
 * header, so it scrolls away the same way on every tab. The account disc is
 * always last.
 */
export function TabRootHeader({
  title,
  actions,
  overArtwork,
}: TabRootHeaderProps) {
  // The bar across the top (`WebShell`) has the title and the account: room for it.
  if (Platform.OS === "web") return <View style={{ height: 68 }} />;
  return (
    <TabHeader
      title={title}
      overArtwork={overArtwork}
      trailing={
        <>
          {actions}
          <AccountButton />
        </>
      }
    />
  );
}

/**
 * How far a page still has to scroll to reach its end: below zero while it is
 * pulled past it (iOS's bounce). A page shorter than its view is at its end.
 */
export const scrollEndGap = (
  contentHeight: number,
  viewHeight: number,
  offset: number,
): number => {
  "worklet";
  // A pull to refresh takes the offset below zero: that is no nearer the end.
  return Math.max(0, contentHeight - viewHeight) - Math.max(offset, 0);
};

/**
 * A tab root's scroll position, on the UI thread: `scrollY` for its
 * `StatusBackdrop` and `endGap` for its `FeedEnd`. The page's scroll view is
 * Reanimated's (`Animated.ScrollView`, `Animated.FlatList`).
 */
export function useTabRootScroll() {
  const scrollY = useSharedValue(0);
  // At its end until the page first scrolls and says otherwise.
  const endGap = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => {
    scrollY.value = event.contentOffset.y;
    endGap.value = scrollEndGap(
      event.contentSize.height,
      event.layoutMeasurement.height,
      event.contentOffset.y,
    );
  });
  return { scrollY, endGap, onScroll };
}

/**
 * The page colour behind the status bar once content scrolls under it. Draw
 * it after the scroll view. A hero starts it where the hero's text reaches,
 * and has a light shade before that: its own scrim scrolls away with it. Both
 * end softly there, for a hard edge would cut the artwork.
 *
 * It mounts with its scroll view (give it the same `key`): a new one starts at
 * the top and sends no event to say so, so `scrollY` starts again here.
 */
export function StatusBackdrop({
  scrollY,
  from = 0,
}: {
  scrollY: SharedValue<number>;
  from?: number;
}) {
  const { top } = useSafeAreaInsets();
  const overHero = from > 0;
  useEffect(() => {
    scrollY.value = 0;
  }, [scrollY]);
  const solid = useAnimatedStyle(() => ({
    opacity: interpolate(
      scrollY.value,
      [from, from + STATUS_BACKDROP_FADE],
      [0, 1],
      Extrapolation.CLAMP,
    ),
  }));
  const shade = useAnimatedStyle(() => ({
    opacity: interpolate(
      scrollY.value,
      HEADER_FADE,
      [0, 1],
      Extrapolation.CLAMP,
    ),
  }));
  if (!overHero) {
    return (
      <Animated.View
        pointerEvents='none'
        style={[styles.backdrop, styles.solid, { height: top }, solid]}
      />
    );
  }
  const height = top + SOFT_END;
  const locations = [0, top / height, 1] as const;
  return (
    <>
      <Animated.View
        testID='status-shade'
        pointerEvents='none'
        style={[styles.backdrop, { height }, shade]}
      >
        <LinearGradient
          colors={[...topScrim, CLEAR]}
          locations={locations}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <Animated.View
        pointerEvents='none'
        style={[styles.backdrop, { height }, solid]}
      >
        <LinearGradient
          colors={[tide.bg, tide.bg, CLEAR]}
          locations={locations}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </>
  );
}

/**
 * A header over a hero, faded out before it slides behind the clock: the
 * status bar has no backdrop while the artwork is still under it.
 */
export function FadingHeader({
  scrollY,
  children,
}: {
  scrollY: SharedValue<number>;
  children: ReactNode;
}) {
  const fade = useAnimatedStyle(() => ({
    opacity: interpolate(
      scrollY.value,
      HEADER_FADE,
      [1, HEADER_FADED],
      Extrapolation.CLAMP,
    ),
  }));
  // Unseen, it takes no touch: the picture under it does. Screen readers
  // still reach it.
  const [faded, setFaded] = useState(false);
  useAnimatedReaction(
    () => scrollY.value >= HEADER_FADE[1],
    (now, before) => {
      if (now !== before) runOnJS(setFaded)(now);
    },
  );
  return (
    <Animated.View
      testID='fading-header'
      style={fade}
      pointerEvents={faded ? "none" : "box-none"}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
  },
  solid: { backgroundColor: tide.bg },
});
