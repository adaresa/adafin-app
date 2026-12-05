import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useSegments } from "expo-router";
import { useAtomValue } from "jotai";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ItemActionSheetHost } from "@/components/common/ItemActionSheetHost";
import {
  getItemNavigation,
  itemRouter,
} from "@/components/common/TouchableItemRouter";
import useRouter from "@/hooks/useAppRouter";
import { apiAtom } from "@/providers/JellyfinProvider";
import { buildItemCards, type CardData, type CardKind } from "./CardData";

type Options = {
  items?: BaseItemDto[];
  cards?: CardData[];
  kind: CardKind;
  cardWidth?: number;
  useEpisodePoster?: boolean;
  showParentTitle?: boolean;
  selectedId?: string | null;
  onPressItem?: (item: BaseItemDto) => void;
  onPressId?: (id: string) => void;
  onLongPressItem?: (item: BaseItemDto) => void;
  onLongPressId?: (id: string) => void;
  enableActionSheet?: boolean;
};

/** The cards, press handling and long-press sheet, apart from `CardRow`'s layout. */
export function useItemCardBehavior({
  items,
  cards: providedCards,
  kind,
  cardWidth,
  useEpisodePoster = false,
  showParentTitle = false,
  selectedId,
  onPressItem,
  onPressId,
  onLongPressItem,
  onLongPressId,
  enableActionSheet = false,
}: Options) {
  const api = useAtomValue(apiAtom);
  const router = useRouter();
  const segments = useSegments();
  const [actionSheetItem, setActionSheetItem] = useState<BaseItemDto | null>(
    null,
  );

  const from = (segments as string[])[2] || "(home)";

  // A ref, so a paged list growing `items` does not give every Card a new handler.
  const itemsRef = useRef(items);
  useLayoutEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const cards = useMemo(
    () =>
      providedCards ??
      buildItemCards(items ?? [], {
        api,
        kind,
        cardWidth,
        useEpisodePoster,
        showParentTitle,
        selectedId,
      }),
    [
      providedCards,
      items,
      api,
      kind,
      cardWidth,
      useEpisodePoster,
      showParentTitle,
      selectedId,
    ],
  );

  const handlePress = useCallback(
    (id: string) => {
      if (onPressId) {
        onPressId(id);
        return;
      }

      const item = itemsRef.current?.find((i) => i.Id === id);
      if (!item) return;

      if (onPressItem) {
        onPressItem(item);
        return;
      }

      // The explicit string route keeps the dynamic [libraryId] through the nested navigator.
      if ("CollectionType" in item && item.CollectionType === "music") {
        router.push(itemRouter(item, from) as any);
        return;
      }

      router.push(getItemNavigation(item, from) as any);
    },
    [from, onPressId, onPressItem, router],
  );

  const handleLongPress = useCallback(
    (id: string) => {
      if (onLongPressId) {
        onLongPressId(id);
        return;
      }

      const item = itemsRef.current?.find((i) => i.Id === id);
      if (!item) return;

      if (onLongPressItem) {
        onLongPressItem(item);
        return;
      }

      setActionSheetItem(item);
    },
    [onLongPressId, onLongPressItem],
  );

  const closeActionSheet = useCallback(() => setActionSheetItem(null), []);

  // Only media items have played/favorite state, unless the screen handles the long press.
  const allowLongPress =
    Boolean(onLongPressId) ||
    (Boolean(items) && (Boolean(onLongPressItem) || enableActionSheet));

  return {
    cards,
    handlePress,
    handleLongPress: allowLongPress ? handleLongPress : undefined,
    /** Renders nothing until a long press. */
    actionSheet: actionSheetItem ? (
      <ItemActionSheetHost
        key={actionSheetItem.Id}
        item={actionSheetItem}
        onClose={closeActionSheet}
      />
    ) : null,
  };
}
