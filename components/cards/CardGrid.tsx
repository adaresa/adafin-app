import type { FlashListProps } from "@shopify/flash-list";
import { FlashList } from "@shopify/flash-list";
import { View } from "react-native";
import type { CardData } from "./CardData";
import { type CardGridOptions, useCardGrid } from "./useCardGrid";

export interface CardGridProps
  extends Omit<CardGridOptions, "kind">,
    Omit<
      FlashListProps<CardData>,
      | "data"
      | "renderItem"
      | "keyExtractor"
      | "numColumns"
      | "ItemSeparatorComponent"
    > {
  /** A new one starts the list again at the top. */
  listKey?: string;
  /** The next page couldn't be fetched. A browser says so with a button that asks again (`onEndReached`); a phone asks on the next scroll. */
  pageFailed?: boolean;
}

/** A page of cards that scrolls: `useCardGrid`'s cells in a list, with the list's own props passed on. */
export function CardGrid({
  items,
  columns,
  onPressItem,
  onLongPressItem,
  enableActionSheet,
  listKey,
  pageFailed: _,
  ...list
}: CardGridProps) {
  const grid = useCardGrid({
    items,
    columns,
    onPressItem,
    onLongPressItem,
    enableActionSheet,
  });
  return (
    <>
      <FlashList
        key={listKey}
        contentInsetAdjustmentBehavior='automatic'
        {...list}
        data={grid.data}
        renderItem={grid.renderItem}
        keyExtractor={grid.keyExtractor}
        numColumns={columns}
        ItemSeparatorComponent={() => <View style={{ height: grid.rowGap }} />}
      />
      {grid.actionSheet}
    </>
  );
}
