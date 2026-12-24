import type { Href } from "expo-router";
import {
  type ComponentType,
  isValidElement,
  type ReactElement,
  useCallback,
  useMemo,
} from "react";
import { getItemNavigation } from "@/components/common/TouchableItemRouter";
import { GRID_POSTER_WIDTH, WebGrid } from "@/features/home/WebGrid";
import type { CardModel } from "@/utils/media/cardModel";
import type { CardGridProps } from "./CardGrid";
import css from "./CardGrid.module.css";
import { cardModelOf } from "./cardModelOf";
import { useItemCardBehavior } from "./useItemCardBehavior";

/** A list takes an element or a component for its parts. */
const part = (given: ComponentType | ReactElement | null | undefined) => {
  if (!given || isValidElement(given)) return given ?? null;
  const Part = given as ComponentType;
  return <Part />;
};

/** A page of cards in a browser: its columns come from the window, and each card is a link. */
export function CardGrid({
  items,
  onPressItem,
  onLongPressItem,
  enableActionSheet,
  listKey,
  pageFailed,
  ListHeaderComponent,
  ListEmptyComponent,
  ListFooterComponent,
  onEndReached,
}: CardGridProps) {
  const { cards, handlePress, handleLongPress, actionSheet } =
    useItemCardBehavior({
      items,
      kind: "portrait",
      cardWidth: GRID_POSTER_WIDTH,
      onPressItem,
      onLongPressItem,
      enableActionSheet,
    });
  const models = useMemo(() => {
    const routes = new Map(
      items.map((item) => [
        item.Id,
        getItemNavigation(item, "") as Href | undefined,
      ]),
    );
    return cards.map((card) =>
      // Where the page opens an item its own way, its usual address would be the wrong link.
      cardModelOf(card, onPressItem ? undefined : routes.get(card.id)),
    );
  }, [items, cards, onPressItem]);
  const press = useCallback(
    (card: CardModel) => handlePress(card.id),
    [handlePress],
  );
  const menu = useMemo(
    () => handleLongPress && ((card: CardModel) => handleLongPress(card.id)),
    [handleLongPress],
  );
  return (
    <div key={listKey} className={css.page}>
      {part(ListHeaderComponent)}
      {models.length > 0 ? (
        <WebGrid
          cards={models}
          failed={pageFailed}
          onEnd={onEndReached ? () => onEndReached() : undefined}
          onPress={press}
          onMenu={menu}
        />
      ) : (
        <div className={css.empty}>{part(ListEmptyComponent)}</div>
      )}
      {part(ListFooterComponent)}
      {actionSheet}
    </div>
  );
}
