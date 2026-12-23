import {
  Children,
  type ReactElement,
  type ReactNode,
  useEffect,
  useState,
} from "react";
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  type StyleProp,
  StyleSheet,
  TVFocusGuideView,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import { TV_SNAP_GRID_ROW, TV_SNAP_TOP, TV_SNAPS } from "@/constants/TVScroll";
import {
  TV_GRID_LOAD_MORE_DISTANCE,
  useScaledTVSizes,
} from "@/constants/TVSizes";
import { tide } from "@/design/colors";
import { scaleSize } from "@/utils/scaleSize";

/** A page that scrolls: a head, and a grid that loads on near its end. */
export function TVPage({
  onEndReached,
  underTabBar = false,
  testID,
  children,
}: {
  /** Asked again and again while the end is near: it must know when a page is on its way. */
  onEndReached?: () => void;
  /** A tab's own page, inside TVBelowTabBar, which leaves the bar its room. */
  underTabBar?: boolean;
  testID?: string;
  children: ReactNode;
}) {
  const { padding } = useScaledTVSizes();

  // A grid no taller than the screen never scrolls: it asks for the next page itself.
  const [viewport, setViewport] = useState(0);
  const [content, setContent] = useState(0);
  useEffect(() => {
    if (viewport > 0 && content > 0 && content <= viewport) onEndReached?.();
  }, [viewport, content, onEndReached]);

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
      {...TV_SNAPS}
      testID={testID}
      onLayout={(event) => setViewport(event.nativeEvent.layout.height)}
      onContentSizeChange={(_width, height) => setContent(height)}
      style={styles.page}
      showsVerticalScrollIndicator={false}
      scrollEventThrottle={64}
      onScroll={onEndReached ? scrolled : undefined}
      contentContainerStyle={[
        styles.content,
        { paddingHorizontal: padding.horizontal },
        underTabBar && styles.underTabBar,
      ]}
    >
      {children}
    </ScrollView>
  );
}

/**
 * As many cards beside each other as fit, and as wide as fills the page: about
 * as large as in a row, a little narrower where that lets one more in.
 */
export function useTVGridCards(like?: number) {
  const { padding, gaps, posters } = useScaledTVSizes();
  const { width: screen } = useWindowDimensions();
  const about = like ?? posters.poster;
  const page = screen - 2 * padding.horizontal;
  const columns = Math.max(
    1,
    Math.round((page + gaps.item) / (about + gaps.item)),
  );
  const width = Math.floor((page - (columns - 1) * gaps.item) / columns);
  return { columns, width };
}

/**
 * Cards that wrap, from the left as every row does. As wide as the page and
 * closed at the sides: tvOS only moves the focus straight ahead, and from the
 * end of a short row Android's search would leave the grid.
 */
export function TVGrid({
  columns,
  underRows = false,
  style,
  children,
}: {
  columns: number;
  /** Not the first thing on its page: its first row doesn't belong to the top. */
  underRows?: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { gaps } = useScaledTVSizes();
  return (
    <TVFocusGuideView
      autoFocus
      trapFocusLeft
      trapFocusRight
      style={[
        styles.grid,
        { columnGap: gaps.item, rowGap: scaleSize(36) },
        style,
      ]}
    >
      {Children.toArray(children).map((card, index) => {
        const mark =
          index < columns && !underRows ? TV_SNAP_TOP : TV_SNAP_GRID_ROW;
        return (
          <View key={(card as ReactElement).key} {...mark}>
            {card}
          </View>
        );
      })}
    </TVFocusGuideView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tide.bg },
  content: {
    gap: scaleSize(40),
    paddingTop: scaleSize(96),
    paddingBottom: scaleSize(120),
  },
  // Room for the first row's focus scale.
  underTabBar: { paddingTop: scaleSize(32) },
  grid: { flexDirection: "row", flexWrap: "wrap" },
});
