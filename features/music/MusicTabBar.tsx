import type { MaterialTopTabBarProps } from "expo-router/js-top-tabs";
import { useCallback, useEffect, useRef } from "react";
import {
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
} from "react-native";
import { tide } from "@/design/colors";
import { Chip } from "@/design/components/Chip";
import { useTideHaptic } from "@/design/haptics";
import { layout } from "@/design/space";

/** The music library's tabs as chips; the pages under them still swipe. */
export function MusicTabBar({
  state,
  descriptors,
  navigateToTab,
}: Pick<MaterialTopTabBarProps, "state" | "descriptors" | "navigateToTab">) {
  const tick = useTideHaptic("select");
  const scroll = useRef<ScrollViewInstance>(null);
  const viewport = useRef(0);
  const content = useRef(0);
  const focused = state.routes[state.index]?.key;

  // The row goes along with the choice: at its start on the first tab, at its
  // end on the last, so a chip past the edge at large text comes into view.
  const share = state.index / Math.max(1, state.routes.length - 1);
  const follow = useCallback(
    (animated: boolean) => {
      const end = Math.max(0, content.current - viewport.current);
      scroll.current?.scrollTo({ x: end * share, animated });
    },
    [share],
  );
  useEffect(() => follow(true), [follow]);

  return (
    <View style={styles.bar}>
      <ScrollView
        ref={scroll}
        horizontal
        showsHorizontalScrollIndicator={false}
        onLayout={(event) => {
          viewport.current = event.nativeEvent.layout.width;
          follow(false);
        }}
        onContentSizeChange={(width) => {
          content.current = width;
          follow(false);
        }}
        contentContainerStyle={styles.chips}
        accessibilityRole='tablist'
      >
        {state.routes.map((route) => (
          <Chip
            key={route.key}
            label={descriptors[route.key]?.options.title ?? route.name}
            selected={route.key === focused}
            onPress={() => {
              if (route.key === focused) return;
              tick();
              navigateToTab(route.key);
            }}
          />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: tide.bg },
  chips: {
    flexDirection: "row",
    gap: layout.chipGap,
    paddingHorizontal: layout.screenMargin,
    paddingTop: 8,
    paddingBottom: 12,
  },
});
