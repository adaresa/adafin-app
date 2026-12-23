import type React from "react";
import { FlatList, StyleSheet, View } from "react-native";
import { TVRowTitle } from "@/components/tv/TVCardRow";
import { TVFocusRow } from "@/components/tv/TVFocusRow";
import { TV_SNAP_ROW_UNDER_FIELD } from "@/constants/TVScroll";
import { useScaledTVSizes } from "@/constants/TVSizes";
import { scaleSize } from "@/utils/scaleSize";

export const TVSeerrRow = <T,>({
  title,
  data,
  keyExtractor,
  renderItem,
  onEndReached,
}: {
  title: string;
  data: T[];
  keyExtractor: (item: T) => string;
  renderItem: (item: T) => React.ReactElement | null;
  onEndReached?: () => void;
}) => {
  const { padding, gaps } = useScaledTVSizes();
  return (
    <View {...TV_SNAP_ROW_UNDER_FIELD} style={styles.row}>
      <TVRowTitle>{title}</TVRowTitle>
      <TVFocusRow>
        <FlatList
          horizontal
          data={data}
          keyExtractor={keyExtractor}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: padding.horizontal,
            // Room for a focused card to grow without being cut by the row.
            paddingVertical: gaps.small,
            gap: gaps.item,
          }}
          style={styles.list}
          removeClippedSubviews={false}
          onEndReached={onEndReached}
          onEndReachedThreshold={0.5}
          renderItem={({ item }) => renderItem(item)}
        />
      </TVFocusRow>
    </View>
  );
};

const styles = StyleSheet.create({
  row: { marginBottom: scaleSize(36) },
  list: { overflow: "visible" },
});
