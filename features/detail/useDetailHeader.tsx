import { useNavigation } from "expo-router";
import { type ReactNode, useCallback, useLayoutEffect } from "react";
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  StyleSheet,
} from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import { tide } from "@/design/colors";
import { FIXED_SHAPE_MAX_FONT_SCALE, type } from "@/design/type";

/** The scroll over which the bar turns solid, and over which its title comes in. */
const FADE_DISTANCE = 28;

interface HeaderScroll {
  y: SharedValue<number>;
  /** What `onTitleLayout` was given to, from the top of the page; nothing fades before it is known. */
  titleTop: SharedValue<number>;
  titleBottom: SharedValue<number>;
  barHeight: SharedValue<number>;
}

/** Clear over the artwork, and solid by the time the page's identity reaches it. */
function HeaderBackground({ y, titleTop, barHeight }: HeaderScroll) {
  const style = useAnimatedStyle(() => {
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
    <Animated.View
      pointerEvents='none'
      onLayout={(event) => {
        barHeight.value = event.nativeEvent.layout.height;
      }}
      style={[StyleSheet.absoluteFill, styles.background, style]}
    />
  );
}

/** The page's name, as the title on the page goes under the bar. */
function HeaderTitle({
  title,
  y,
  titleBottom,
  barHeight,
}: HeaderScroll & { title: string }) {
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
      style={[type.barTitle, styles.title, style]}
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
      headerBackground: () => <HeaderBackground {...scroll} />,
      // iOS sizes the title once, as it is added: added empty, it stays empty.
      headerTitle: title ? () => <HeaderTitle title={title} {...scroll} /> : "",
      headerRight: headerRight ?? undefined,
    });
  }, [navigation, title, headerRight, y, titleTop, titleBottom, barHeight]);

  return { onScroll, onTitleLayout };
}

const styles = StyleSheet.create({
  background: { backgroundColor: tide.bg },
  title: { color: tide.text },
});
