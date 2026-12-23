import { type ReactElement, useCallback } from "react";
import { FlatList, StyleSheet } from "react-native";
import { useScaledTVSizes } from "@/constants/TVSizes";
import { TVFocusRow } from "./TVFocusRow";

interface TVHorizontalListProps<T> {
  data: T[];
  keyExtractor: (item: T, index: number) => string;
  renderItem: (info: { item: T; index: number }) => ReactElement | null;
  /** The page's own, which the row scrolls under, edge to edge. */
  horizontalPadding?: number;
}

/** A row inside a page that has its own side padding. */
export function TVHorizontalList<T>({
  data,
  keyExtractor,
  renderItem,
  horizontalPadding = 0,
}: TVHorizontalListProps<T>) {
  const { gaps } = useScaledTVSizes();
  const render = useCallback(
    ({ item, index }: { item: T; index: number }) =>
      renderItem({ item, index }),
    [renderItem],
  );
  return (
    <TVFocusRow>
      <FlatList
        horizontal
        data={data}
        keyExtractor={keyExtractor}
        renderItem={render}
        showsHorizontalScrollIndicator={false}
        removeClippedSubviews={false}
        initialNumToRender={8}
        windowSize={5}
        style={[styles.list, { marginHorizontal: -horizontalPadding }]}
        contentContainerStyle={{
          paddingHorizontal: horizontalPadding,
          paddingVertical: gaps.small,
          gap: gaps.item,
        }}
      />
    </TVFocusRow>
  );
}

const styles = StyleSheet.create({ list: { overflow: "visible" } });
