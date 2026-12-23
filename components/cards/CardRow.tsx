import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  useWindowDimensions,
  View,
  type ViewProps,
} from "react-native";
import { SectionHeader } from "@/components/common/SectionHeader";
import { Text } from "@/components/common/Text";
import { tide } from "@/design/colors";
import { layout as screenLayout } from "@/design/space";
import { Card } from "./Card";
import {
  CARD_LAYOUTS,
  type CardData,
  type CardKind,
  type CardSlots,
  cardRowHeight,
  posterTextHeight,
} from "./CardData";
import { CardRowSkeleton } from "./CardRowSkeleton";
import { useItemCardBehavior } from "./useItemCardBehavior";

interface Props extends ViewProps {
  title?: string | null;
  onPressSeeAll?: () => void;
  seeAllLabel?: string;
  /** In place of the heading the title draws. */
  header?: React.ReactNode;
  /** The screen's margin, where it is not the design's. */
  contentInset?: number;
  kind?: CardKind;

  items?: BaseItemDto[];
  /** For anything that isn't a `BaseItemDto` (cast members). */
  cards?: CardData[];

  useEpisodePoster?: boolean;
  showParentTitle?: boolean;
  selectedId?: string | null;
  scrollToId?: string | null;

  textPlacement?: "over" | "below";
  /** Memoize at the call site. */
  slots?: Pick<CardSlots, "overlay" | "footer">;
  /** Height under each card for "below" text and `slots.footer`; the row can't measure it. A poster's own text is added. */
  footerHeight?: number;

  loading?: boolean;
  loadingMore?: boolean;
  onEndReached?: () => void;
  emptyText?: string;
  hideIfEmpty?: boolean;

  onPressItem?: (item: BaseItemDto) => void;
  onPressId?: (id: string) => void;
  onLongPressItem?: (item: BaseItemDto) => void;
  onLongPressId?: (id: string) => void;
  headerAccessory?: React.ReactNode;
  /** Long press opens the played/favorite sheet (items mode). Off by default, so converting a row adds no hidden affordance. */
  enableActionSheet?: boolean;
}

/** A horizontal row of media cards with its heading, skeleton and empty state. */
export const CardRow: React.FC<Props> = ({
  title,
  onPressSeeAll,
  seeAllLabel,
  header,
  contentInset = screenLayout.screenMargin,
  kind = "wide",
  items,
  cards: providedCards,
  useEpisodePoster = false,
  showParentTitle = false,
  selectedId,
  scrollToId,
  textPlacement,
  slots,
  footerHeight = 0,
  loading = false,
  loadingMore = false,
  onEndReached,
  emptyText,
  hideIfEmpty = false,
  onPressItem,
  onPressId,
  onLongPressItem,
  onLongPressId,
  headerAccessory,
  enableActionSheet = false,
  ...props
}) => {
  const { cards, handlePress, handleLongPress, actionSheet } =
    useItemCardBehavior({
      items,
      cards: providedCards,
      kind,
      useEpisodePoster,
      showParentTitle,
      selectedId,
      onPressItem,
      onPressId,
      onLongPressItem,
      onLongPressId,
      enableActionSheet,
    });

  const layout = CARD_LAYOUTS[kind];
  const { fontScale } = useWindowDimensions();
  const textHeight =
    kind === "portrait" && !textPlacement ? posterTextHeight(fontScale) : 0;
  const listRef = useRef<FlashListRef<CardData>>(null);
  const stride = layout.cardWidth + layout.spacing;

  // Scrolling before the list has measured is silently ignored.
  const [isMeasured, setIsMeasured] = useState(false);
  const handleContentSizeChange = useCallback((width: number) => {
    if (width > 0) setIsMeasured(true);
  }, []);

  // Only a *change* of scrollToId scrolls, so it never fights the user's scrolling.
  const scrolledToId = useRef<string | null>(null);
  useEffect(() => {
    if (!isMeasured || !scrollToId || scrollToId === scrolledToId.current)
      return;
    const index = cards.findIndex((card) => card.id === scrollToId);
    if (index < 0) return;
    scrolledToId.current = scrollToId;
    listRef.current?.scrollToOffset({ offset: index * stride, animated: true });
  }, [isMeasured, scrollToId, cards, stride]);

  const Separator = useMemo(
    () => () => <View style={{ width: layout.spacing }} />,
    [layout.spacing],
  );

  const renderCard = useCallback(
    ({ item }: { item: CardData }) => (
      <Card
        card={item}
        kind={kind}
        textPlacement={textPlacement}
        slots={slots}
        onPress={handlePress}
        onLongPress={handleLongPress}
      />
    ),
    [kind, textPlacement, slots, handlePress, handleLongPress],
  );

  const isEmpty = cards.length === 0;
  if (hideIfEmpty && isEmpty && !loading) return null;

  return (
    <View {...props}>
      {header ??
        (Boolean(title) && (
          <SectionHeader
            title={title as string}
            actionLabel={seeAllLabel}
            actionDisabled={loading}
            onPressAction={onPressSeeAll}
            accessory={headerAccessory}
            inset={contentInset}
          />
        ))}

      {loading ? (
        <View style={{ paddingBottom: textHeight }}>
          <CardRowSkeleton kind={kind} contentInset={contentInset} />
        </View>
      ) : isEmpty ? (
        emptyText ? (
          <View style={{ paddingHorizontal: contentInset }}>
            <Text className='text-neutral-500'>{emptyText}</Text>
          </View>
        ) : null
      ) : (
        <View
          style={{ height: cardRowHeight(kind) + textHeight + footerHeight }}
        >
          <FlashList
            ref={listRef}
            data={cards}
            renderItem={renderCard}
            keyExtractor={(card) => card.id}
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={stride}
            snapToAlignment='start'
            decelerationRate='fast'
            onEndReached={onEndReached}
            onEndReachedThreshold={0.5}
            onContentSizeChange={handleContentSizeChange}
            ItemSeparatorComponent={Separator}
            ListFooterComponent={
              loadingMore ? (
                <View
                  style={{
                    width: 48,
                    height: "100%",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <ActivityIndicator size='small' color={tide.accentText} />
                </View>
              ) : null
            }
            contentContainerStyle={{
              paddingHorizontal: contentInset,
              paddingVertical: layout.verticalPadding,
            }}
          />
        </View>
      )}

      {actionSheet}
    </View>
  );
};
