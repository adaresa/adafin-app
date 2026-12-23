import type { ReactNode } from "react";
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import {
  TV_GRID_LOAD_MORE_DISTANCE,
  useScaledTVSizes,
} from "@/constants/TVSizes";
import { tide } from "@/design/colors";
import { scaleSize } from "@/utils/scaleSize";

/** A pushed page that scrolls: a head, and a grid that loads on near its end. */
export function TVPage({
  onEndReached,
  children,
}: {
  onEndReached?: () => void;
  children: ReactNode;
}) {
  const { padding } = useScaledTVSizes();
  const scrolled = ({
    nativeEvent: { layoutMeasurement, contentOffset, contentSize },
  }: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (
      layoutMeasurement.height + contentOffset.y >=
      contentSize.height - scaleSize(TV_GRID_LOAD_MORE_DISTANCE)
    )
      onEndReached?.();
  };
  return (
    <ScrollView
      style={styles.page}
      showsVerticalScrollIndicator={false}
      scrollEventThrottle={64}
      onScroll={onEndReached ? scrolled : undefined}
      contentContainerStyle={[
        styles.content,
        { paddingHorizontal: padding.horizontal },
      ]}
    >
      {children}
    </ScrollView>
  );
}

/** Cards that wrap, from the left as every row does. */
export function TVGrid({ children }: { children: ReactNode }) {
  const { gaps } = useScaledTVSizes();
  return <View style={[styles.grid, { gap: gaps.item }]}>{children}</View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tide.bg },
  content: {
    gap: scaleSize(40),
    paddingTop: scaleSize(96),
    paddingBottom: scaleSize(120),
  },
  grid: { flexDirection: "row", flexWrap: "wrap" },
});
