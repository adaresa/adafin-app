import { memo, useCallback } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import { TV_SNAP_ROW } from "@/constants/TVScroll";
import { useScaledTVSizes } from "@/constants/TVSizes";
import type { CardModel } from "@/utils/media/cardModel";
import { scaleSize } from "@/utils/scaleSize";
import { TVFocusRow } from "./TVFocusRow";
import { TVMediaCard } from "./TVMediaCard";
import { TVText } from "./TVText";

/** A named row of posters. Nothing without cards. */
export const TVCardRow = memo(function TVCardRow({
  title,
  cards,
  onPress,
  onLongPress,
}: {
  title: string;
  cards: CardModel[];
  onPress: (card: CardModel) => void;
  onLongPress?: (card: CardModel) => void;
}) {
  const sizes = useScaledTVSizes();
  const width = sizes.posters.poster;
  const renderItem = useCallback(
    ({ item }: { item: CardModel }) => (
      <TVMediaCard
        card={item}
        shape='poster'
        width={width}
        onPress={onPress}
        onLongPress={onLongPress}
      />
    ),
    [width, onPress, onLongPress],
  );
  if (cards.length === 0) return null;
  return (
    <View {...TV_SNAP_ROW}>
      <TVRowTitle>{title}</TVRowTitle>
      <TVFocusRow>
        <FlatList
          horizontal
          data={cards}
          keyExtractor={keyOf}
          renderItem={renderItem}
          showsHorizontalScrollIndicator={false}
          style={styles.list}
          contentContainerStyle={{
            paddingHorizontal: sizes.padding.horizontal,
            paddingVertical: sizes.gaps.small,
            gap: sizes.gaps.item,
          }}
          removeClippedSubviews={false}
          initialNumToRender={8}
          windowSize={3}
        />
      </TVFocusRow>
    </View>
  );
});

const keyOf = (card: CardModel) => card.id;

/** A row's name, in line with its first card. */
export function TVRowTitle({ children }: { children: string }) {
  const sizes = useScaledTVSizes();
  return (
    <TVText
      variant='heading'
      numberOfLines={1}
      style={[styles.title, { marginHorizontal: sizes.padding.horizontal }]}
    >
      {children}
    </TVText>
  );
}

const styles = StyleSheet.create({
  title: { marginBottom: scaleSize(8) },
  list: { overflow: "visible" },
});
