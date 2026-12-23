import { LinearGradient } from "expo-linear-gradient";
import { useNavigation } from "expo-router";
import { type ReactNode, useCallback, useLayoutEffect } from "react";
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  StyleSheet,
  View,
} from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import { tide, withAlpha } from "@/design/colors";
import { FIXED_SHAPE_MAX_FONT_SCALE, type } from "@/design/type";
import { useSerifLine } from "@/design/useSerifLine";

/** The scroll over which the bar turns solid, and over which its title comes in. */
const FADE_DISTANCE = 28;

const SHADE = [
  withAlpha(tide.bg, 0.7),
  withAlpha(tide.bg, 0.55),
  withAlpha(tide.bg, 0),
] as const;
const SHADE_LOCATIONS = [0, 0.8, 1] as const;

/** Android's bar is this tall, with its icons centred this far from either edge. */
const TOOLBAR_HEIGHT = 56;
const ICON_CENTER = 28;
const DISC = 40;
/** The back arrow sits this much below the bar's middle, where the other buttons are put. */
const ARROW_DROP = 4;
/** An icon and the gap after it, in `HeaderButtonGroup`. */
const ICON_STEP = 40;

interface HeaderScroll {
  y: SharedValue<number>;
  /** What `onTitleLayout` was given to, from the top of the page; nothing fades before it is known. */
  titleTop: SharedValue<number>;
  titleBottom: SharedValue<number>;
  barHeight: SharedValue<number>;
}

/**
 * Clear over the artwork, and solid by the time the page's title reaches it.
 * On the way a soft shade comes in, since the picture's own scrim has scrolled
 * off the clock; it ends clear, so no edge shows across the picture.
 */
function HeaderBackground({
  y,
  titleTop,
  barHeight,
  buttons,
}: HeaderScroll & { buttons: number }) {
  const shade = useAnimatedStyle(() => ({
    opacity: interpolate(
      y.value,
      [0, FADE_DISTANCE],
      [0, 1],
      Extrapolation.CLAMP,
    ),
  }));
  const solid = useAnimatedStyle(() => {
    const end = titleTop.value - barHeight.value - FADE_DISTANCE;
    return {
      opacity: interpolate(
        y.value,
        [end - FADE_DISTANCE, end],
        [0, 1],
        Extrapolation.CLAMP,
      ),
    };
  });
  return (
    <View
      pointerEvents='none'
      onLayout={(event) => {
        barHeight.value = event.nativeEvent.layout.height;
      }}
      style={StyleSheet.absoluteFill}
    >
      <Animated.View
        testID='header-shade'
        style={[StyleSheet.absoluteFill, shade]}
      >
        <LinearGradient
          colors={SHADE}
          locations={SHADE_LOCATIONS}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <Animated.View
        testID='header-solid'
        style={[StyleSheet.absoluteFill, styles.background, solid]}
      />
      {/* iOS puts its own glass behind the buttons; on Android a bright picture swallowed them. */}
      {Platform.OS === "android" ? (
        <>
          <View style={[styles.disc, styles.back]} />
          {buttons > 0 ? (
            <View
              testID='header-buttons-disc'
              style={[
                styles.disc,
                styles.right,
                buttons > 1 && { width: DISC + buttons * ICON_STEP - 24 },
              ]}
            />
          ) : null}
        </>
      ) : null}
    </View>
  );
}

/** The page's name, as the title on the page goes under the bar. */
function HeaderTitle({
  title,
  y,
  titleBottom,
  barHeight,
}: HeaderScroll & { title: string }) {
  const serifLine = useSerifLine();
  const style = useAnimatedStyle(() => {
    const end = titleBottom.value - barHeight.value;
    return {
      opacity: interpolate(
        y.value,
        [end - FADE_DISTANCE, end],
        [0, 1],
        Extrapolation.CLAMP,
      ),
    };
  });
  return (
    <Animated.Text
      numberOfLines={1}
      maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
      // The title on the page is the heading.
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
      style={[type.barTitle, styles.title, serifLine, style]}
    >
      {title}
    </Animated.Text>
  );
}

/**
 * The header of a page with artwork at its top: clear over the picture (whose
 * own scrim keeps the clock and buttons readable), then solid with the page's
 * name as the page scrolls under it. Give the page's scroll view `onScroll`,
 * and the view that holds the title `onTitleLayout`: its parent must start at
 * the top of the page. Without a title the header stays clear, for a page
 * still loading.
 */
export function useDetailHeader(
  title: string | null | undefined,
  /** Null for no buttons: iOS draws a pill around an empty group. */
  headerRight?: (() => ReactNode) | null,
  /** How many buttons that draws. */
  buttons = 0,
) {
  const navigation = useNavigation();
  const y = useSharedValue(0);
  const titleTop = useSharedValue(Number.MAX_SAFE_INTEGER);
  const titleBottom = useSharedValue(Number.MAX_SAFE_INTEGER);
  const barHeight = useSharedValue(0);

  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      y.value = event.nativeEvent.contentOffset.y;
    },
    [y],
  );
  const onTitleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { layout } = event.nativeEvent;
      titleTop.value = layout.y;
      titleBottom.value = layout.y + layout.height;
    },
    [titleTop, titleBottom],
  );

  useLayoutEffect(() => {
    const scroll = { y, titleTop, titleBottom, barHeight };
    navigation.setOptions({
      // For the back button of the page opened from this one.
      title: title ?? "",
      headerTransparent: true,
      headerShadowVisible: false,
      headerStyle: { backgroundColor: "transparent" },
      headerBackground: () => (
        <HeaderBackground {...scroll} buttons={buttons} />
      ),
      // iOS sizes the title once, as it is added: added empty, it stays empty.
      headerTitle: title ? () => <HeaderTitle title={title} {...scroll} /> : "",
      // On one line with the back arrow.
      headerRight:
        headerRight && Platform.OS === "android"
          ? () => <View style={styles.buttons}>{headerRight()}</View>
          : (headerRight ?? undefined),
    });
  }, [
    navigation,
    title,
    headerRight,
    buttons,
    y,
    titleTop,
    titleBottom,
    barHeight,
  ]);

  return { onScroll, onTitleLayout };
}

const styles = StyleSheet.create({
  background: { backgroundColor: tide.bg },
  title: { color: tide.text },
  buttons: { paddingTop: 2 * ARROW_DROP },
  disc: {
    position: "absolute",
    bottom: (TOOLBAR_HEIGHT - DISC) / 2 - ARROW_DROP,
    width: DISC,
    height: DISC,
    borderRadius: DISC / 2,
    backgroundColor: withAlpha(tide.bg, 0.45),
  },
  back: { left: ICON_CENTER - DISC / 2 },
  right: { right: ICON_CENTER - DISC / 2 },
});
