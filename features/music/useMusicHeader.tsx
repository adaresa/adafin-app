import { useNavigation } from "expo-router";
import { useCallback, useLayoutEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  StyleSheet,
} from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import {
  HeaderButton,
  HeaderButtonGroup,
} from "@/components/common/HeaderButton";
import { HeaderIcon } from "@/components/common/HeaderIcon";
import { tide } from "@/design/colors";
import { FIXED_SHAPE_MAX_FONT_SCALE, type } from "@/design/type";
import { useCastOffered } from "@/features/casting/useCastOffered";

// Cast is off on TV.
const Chromecast = Platform.isTV ? null : require("@/components/Chromecast");

/** The scroll over which the bar turns solid, and over which its title comes in. */
const FADE_DISTANCE = 28;

interface HeaderScroll {
  y: SharedValue<number>;
  /** The page's title, from the top of the page; nothing fades before it is known. */
  titleTop: SharedValue<number>;
  titleBottom: SharedValue<number>;
  barHeight: SharedValue<number>;
}

/** Clear over the cover, and solid by the time the page's title reaches it. */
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
 * The header of an album, artist or playlist: clear over the artwork, then
 * solid with the page's name as the list scrolls under it. Holds Cast, and the
 * page's options when it has some.
 */
export function useMusicHeader(
  title: string | null | undefined,
  onOptionsPress?: () => void,
) {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const castOffered = useCastOffered();
  const showCast = Boolean(Chromecast && castOffered);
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
      // With no button, no group: iOS draws a pill around an empty one.
      headerRight:
        showCast || onOptionsPress
          ? () => (
              <HeaderButtonGroup>
                {showCast && <Chromecast.Chromecast />}
                {onOptionsPress && (
                  <HeaderButton
                    onPress={onOptionsPress}
                    accessibilityRole='button'
                    accessibilityLabel={t("music.playlist_options")}
                  >
                    <HeaderIcon name='more' />
                  </HeaderButton>
                )}
              </HeaderButtonGroup>
            )
          : undefined,
    });
  }, [
    navigation,
    title,
    onOptionsPress,
    showCast,
    t,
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
});
