import type { MaterialTopTabBarProps } from "expo-router/js-top-tabs";
import { useEffect, useRef } from "react";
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

/** What of the chip before the chosen one stays in view. */
const PEEK = 60;

/** The music library's tabs as chips; the pages under them still swipe. */
export function MusicTabBar({
  state,
  descriptors,
  navigateToTab,
}: Pick<MaterialTopTabBarProps, "state" | "descriptors" | "navigateToTab">) {
  const tick = useTideHaptic("select");
  const scroll = useRef<ScrollViewInstance>(null);
  const offsets = useRef(new Map<string, number>());
  const viewport = useRef(0);
  const content = useRef(0);
  const focused = state.routes[state.index]?.key;

  // Chosen or swiped to, a chip off the edge comes into view.
  useEffect(() => {
    const x = offsets.current.get(focused ?? "");
    console.log("tabbar", x, content.current, viewport.current);
    if (x === undefined) return;
    // Android scrolls to what it is told, also past the end.
    const end = Math.max(0, content.current - viewport.current);
    scroll.current?.scrollTo({
      x: Math.min(end, Math.max(0, x - PEEK)),
      animated: true,
    });
  }, [focused]);

  return (
    <View style={styles.bar}>
      <ScrollView
        ref={scroll}
        horizontal
        showsHorizontalScrollIndicator={false}
        onLayout={(event) => {
          viewport.current = event.nativeEvent.layout.width;
        }}
        onContentSizeChange={(width) => {
          content.current = width;
        }}
        contentContainerStyle={styles.chips}
        accessibilityRole='tablist'
      >
        {state.routes.map((route) => (
          <View
            key={route.key}
            onLayout={(event) =>
              offsets.current.set(route.key, event.nativeEvent.layout.x)
            }
          >
            <Chip
              label={descriptors[route.key]?.options.title ?? route.name}
              selected={route.key === focused}
              onPress={() => {
                if (route.key === focused) return;
                tick();
                navigateToTab(route.key);
              }}
            />
          </View>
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
