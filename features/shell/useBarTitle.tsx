import { useNavigation } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useLayoutEffect } from "react";
import { Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { tide } from "@/design/colors";
import { TideText } from "@/design/components/TideText";
import { duration } from "@/design/motion";
import { type } from "@/design/type";

/** Space above the large title of a page that uses `useBarTitle`. */
export const PAGE_TITLE_TOP = Platform.OS === "web" ? 24 : 4;

/** Solid: rows scrolling under a see-through bar read through its title. */
const BarBackground = () => (
  <View style={[StyleSheet.absoluteFill, styles.bar]} />
);

/** The page's title again, small, in the bar once its own has scrolled away. */
function BarTitle({
  title,
  shown,
}: {
  title: string;
  shown: SharedValue<number>;
}) {
  const fade = useAnimatedStyle(() => ({ opacity: shown.value }));
  return (
    // The page's own title is the one a screen reader finds.
    <Animated.View
      style={fade}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      <TideText variant='barTitle' numberOfLines={1}>
        {title}
      </TideText>
    </Animated.View>
  );
}

/** For a page that draws its own title: the `onScroll` that brings it into the bar. */
export function useBarTitle(title: string) {
  const navigation = useNavigation();
  // Measured, because in the account sheet the bar leaves out the status bar.
  const headerHeight = useHeaderHeight();
  const shown = useSharedValue(0);
  const titleGone = useSharedValue(false);
  useLayoutEffect(() => {
    if (Platform.isTV) return;
    navigation.setOptions({
      headerTitle: () => <BarTitle title={title} shown={shown} />,
      ...(Platform.OS === "ios" ? { headerBackground: BarBackground } : {}),
    });
  }, [navigation, title, shown]);

  // On iOS the page starts under the see-through bar, at minus its height.
  const start = Platform.OS === "ios" ? -headerHeight : 0;
  // Scrolled this far, the last of the page's own title is under the bar.
  const { fontScale } = useWindowDimensions();
  const titleBottom =
    PAGE_TITLE_TOP + (type.largeTitle.lineHeight ?? 0) * fontScale;
  const onScroll = useAnimatedScrollHandler((event) => {
    const gone = event.contentOffset.y > start + titleBottom;
    // A fade started again on every frame would drag until the scroll ends.
    if (gone === titleGone.value) return;
    titleGone.value = gone;
    shown.value = withTiming(gone ? 1 : 0, { duration: duration.fast });
  });
  return onScroll;
}

const styles = StyleSheet.create({
  bar: { backgroundColor: tide.bg },
});
