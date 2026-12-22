import { useNavigation } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { type ReactNode, useLayoutEffect } from "react";
import { Platform, StyleSheet, useWindowDimensions, View } from "react-native";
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
import { layout } from "@/design/space";
import { type } from "@/design/type";

/** The column's width on a tablet. */
const MAX_WIDTH = 640;

interface SettingsPageProps {
  title: string;
  /** What the page is for, when the title alone does not say it. */
  hint?: string;
  children: ReactNode;
}

const PADDING_TOP = 4;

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

/**
 * A page of settings: a serif title as on the tabs, and groups a section gap
 * apart, so a group sets no margin of its own. The navigation bar above it
 * holds the back button (`drawsTitle` in accountScreens), and the title again
 * once the page has scrolled past it.
 */
export function SettingsPage({ title, hint, children }: SettingsPageProps) {
  const insets = useSafeAreaInsets();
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
    PADDING_TOP + (type.largeTitle.lineHeight ?? 0) * fontScale;
  const onScroll = useAnimatedScrollHandler((event) => {
    const gone = event.contentOffset.y > start + titleBottom;
    // A fade started again on every frame would drag until the scroll ends.
    if (gone === titleGone.value) return;
    titleGone.value = gone;
    shown.value = withTiming(gone ? 1 : 0, { duration: duration.fast });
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
  bar: { backgroundColor: tide.bg },
  column: {
    width: "100%",
    maxWidth: MAX_WIDTH,
    alignSelf: "center",
    paddingTop: PADDING_TOP,
    gap: layout.sectionGapAbove,
  },
  hint: { marginTop: 6 },
});
