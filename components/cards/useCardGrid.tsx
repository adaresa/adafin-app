import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useCallback, useMemo } from "react";
import { useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Card } from "./Card";
import {
  CARD_LAYOUTS,
  type CardData,
  type CardKind,
  posterTextHeight,
} from "./CardData";
import { useItemCardBehavior } from "./useItemCardBehavior";

/** As in Watch's grid: a row's text must not read as the next row's. */
const POSTER_ROW_GAP = 18;

export interface CardGridOptions {
  items: BaseItemDto[];
  columns: number;
  kind?: CardKind;
  onPressItem?: (item: BaseItemDto) => void;
  onLongPressItem?: (item: BaseItemDto) => void;
  enableActionSheet?: boolean;
}

/** `CardRow`'s cards as grid cells; the screen keeps its own list, header and paging. */
export function useCardGrid({
  items,
  columns,
  kind = "portrait",
  onPressItem,
  onLongPressItem,
  enableActionSheet,
}: CardGridOptions) {
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const layout = CARD_LAYOUTS[kind];
  const cardWidth = useMemo(() => {
    const safeColumns = Math.max(columns, 1);
    const available =
      windowWidth -
      insets.left -
      insets.right -
      layout.contentInset * 2 -
      layout.spacing * (safeColumns - 1);
    return Math.floor(available / safeColumns);
  }, [windowWidth, insets.left, insets.right, columns, layout]);

  const { cards, handlePress, handleLongPress, actionSheet } =
    useItemCardBehavior({
      items,
      kind,
      cardWidth,
      onPressItem,
      onLongPressItem,
      enableActionSheet,
    });

  // A grid row is as tall as its tallest cell, so mixed poster and square art would leave
  // ragged gaps: every cell reserves the tallest card's height.
  const artworkHeight = useMemo(() => {
    if (cards.length === 0) return cardWidth / layout.aspectRatio;
    const tallest = cards.reduce(
      (min, card) => Math.min(min, card.aspectRatio ?? layout.aspectRatio),
      Number.POSITIVE_INFINITY,
    );
    return cardWidth / tallest;
  }, [cards, cardWidth, layout.aspectRatio]);
  const cellHeight =
    artworkHeight + (kind === "portrait" ? posterTextHeight(fontScale) : 0);

  // Nudge each card within its wider column to keep even gutters; padding the list would
  // stop a header spanning the full width.
  const columnOffset = useCallback(
    (index: number) => {
      const safeColumns = Math.max(columns, 1);
      const column = index % safeColumns;
      return (
        layout.contentInset +
        (column * (layout.spacing - layout.contentInset * 2)) / safeColumns
      );
    },
    [columns, layout],
  );

  const renderItem = useCallback(
    ({ item, index }: { item: CardData; index: number }) => (
      <View
        style={{
          width: "100%",
          height: cellHeight,
          paddingLeft: columnOffset(index),
        }}
      >
        <Card
          card={item}
          kind={kind}
          width={cardWidth}
          onPress={handlePress}
          onLongPress={handleLongPress}
        />
      </View>
    ),
    [cardWidth, cellHeight, columnOffset, kind, handlePress, handleLongPress],
  );

  const keyExtractor = useCallback((card: CardData) => card.id, []);

  return {
    data: cards,
    renderItem,
    keyExtractor,
    rowGap: kind === "portrait" ? POSTER_ROW_GAP : layout.spacing,
    /** Renders nothing until a long press. */
    actionSheet,
  };
}
