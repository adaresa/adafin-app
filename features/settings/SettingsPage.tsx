import { useNavigation } from "expo-router";
import { type ReactNode, useLayoutEffect } from "react";
import { Platform, StyleSheet, View } from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tide } from "@/design/colors";
import { TideText } from "@/design/components/TideText";
import { duration } from "@/design/motion";
import { layout, sizes } from "@/design/space";

/** The column's width on a tablet. */
const MAX_WIDTH = 640;

interface SettingsPageProps {
  title: string;
  /** What the page is for, when the title alone does not say it. */
  hint?: string;
  children: ReactNode;
}

/** Scrolled this far, the title has gone under the bar. */
const TITLE_GONE = 36;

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

/**
 * A page of settings: a serif title as on the tabs, and groups a section gap
 * apart, so a group sets no margin of its own. The navigation bar above it
 * holds the back button (`drawsTitle` in accountScreens), and the title again
 * once the page has scrolled past it.
 */
export function SettingsPage({ title, hint, children }: SettingsPageProps) {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const shown = useSharedValue(0);
  useLayoutEffect(() => {
    if (Platform.isTV) return;
    navigation.setOptions({
      headerTitle: () => <BarTitle title={title} shown={shown} />,
    });
  }, [navigation, title, shown]);

  // On iOS the page starts under the see-through bar, at minus its height.
  const start = Platform.OS === "ios" ? -(insets.top + sizes.minTarget) : 0;
  const onScroll = useAnimatedScrollHandler((event) => {
    const gone = event.contentOffset.y > start + TITLE_GONE ? 1 : 0;
    shown.value = withTiming(gone, { duration: duration.fast });
  });
  return (
    <Animated.ScrollView
      onScroll={onScroll}
      scrollEventThrottle={16}
      style={styles.screen}
      contentInsetAdjustmentBehavior='automatic'
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps='handled'
      contentContainerStyle={{
        paddingLeft: insets.left + layout.screenMargin,
        paddingRight: insets.right + layout.screenMargin,
        paddingBottom: insets.bottom + 32,
      }}
    >
      <View style={styles.column}>
        <View>
          <TideText variant='largeTitle' accessibilityRole='header'>
            {title}
          </TideText>
          {hint ? (
            <TideText variant='bodySmall' color='text2' style={styles.hint}>
              {hint}
            </TideText>
          ) : null}
        </View>
        {children}
      </View>
    </Animated.ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tide.bg },
  column: {
    width: "100%",
    maxWidth: MAX_WIDTH,
    alignSelf: "center",
    paddingTop: 4,
    gap: layout.sectionGapAbove,
  },
  hint: { marginTop: 6 },
});
