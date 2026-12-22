import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tide } from "@/design/colors";
import { TideText } from "@/design/components/TideText";
import { layout } from "@/design/space";
import { PAGE_TITLE_TOP, useBarTitle } from "@/features/shell/useBarTitle";

/** The column's width on a tablet. */
const MAX_WIDTH = 640;

interface SettingsPageProps {
  title: string;
  /** What the page is for, when the title alone does not say it. */
  hint?: string;
  children: ReactNode;
}

/**
 * A page of settings: a serif title as on the tabs, and groups a section gap
 * apart, so a group sets no margin of its own. The navigation bar above it
 * holds the back button (`drawsTitle` in accountScreens), and the title again
 * once the page has scrolled past it.
 */
export function SettingsPage({ title, hint, children }: SettingsPageProps) {
  const insets = useSafeAreaInsets();
  const onScroll = useBarTitle(title);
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
    paddingTop: PAGE_TITLE_TOP,
    gap: layout.sectionGapAbove,
  },
  hint: { marginTop: 6 },
});
