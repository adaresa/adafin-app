import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { Href } from "expo-router";
import { useSegments } from "expo-router";
import { type ComponentProps, useMemo } from "react";
import {
  getItemNavigation,
  itemRouter,
} from "@/components/common/TouchableItemRouter";
import { aspect } from "@/design/space";
import { WebCard, WebCardSkeleton } from "@/features/home/WebCard";
import { WebStrip } from "@/features/home/WebStrip";
import { useReached } from "@/hooks/useReached";
import type { CardImage, CardModel } from "@/utils/media/cardModel";
import type { CardData, CardKind } from "./CardData";
import type { CardRow as PhoneCardRow } from "./CardRow";
import css from "./CardRow.module.css";
import { useItemCardBehavior } from "./useItemCardBehavior";

type Props = ComponentProps<typeof PhoneCardRow>;

/** The widest a card of the browser's rows gets: what its picture is asked for. */
const IMAGE_WIDTH: Record<CardKind, number> = { portrait: 208, wide: 364 };
const SKELETON_CARDS = 10;

const routeOf = (item: BaseItemDto, from: string) =>
  ("CollectionType" in item && item.CollectionType === "music"
    ? itemRouter(item, from)
    : getItemNavigation(item, from)) as Href;

/** The row's card as the browser's one card draws it. */
const modelOf = (card: CardData, route: Href | undefined): CardModel => {
  const image = (shape: number): CardImage => ({
    uri: card.imageUrl ?? undefined,
    aspect: shape,
    fit: "fill",
  });
  return {
    id: card.id,
    // Only words and pictures are read from here: a row says nothing about the kind.
    kind: "movie",
    mediaKind: "movie",
    mediaLabel: "",
    title: card.title,
    subtitle: card.subtitle ?? undefined,
    poster: image(aspect.poster),
    wide: image(aspect.landscape),
    progress: card.progress
      ? { fraction: card.progress, left: card.subtitle ?? undefined }
      : card.subtitle
        ? { fraction: 0, left: card.subtitle }
        : undefined,
    badges: {
      newCount: card.badgeLabel ? 1 : 0,
      newLabel: card.badgeLabel ?? undefined,
      downloaded: false,
      finished: false,
    },
    route,
    accessibilityLabel: [card.title, card.subtitle].filter(Boolean).join(", "),
  };
};

/** `CardRow` in a browser: the same rows with Home's cards and arrows. */
export function CardRow({
  title,
  onPressSeeAll,
  seeAllLabel,
  header,
  kind = "wide",
  items,
  cards: providedCards,
  useEpisodePoster,
  showParentTitle,
  selectedId,
  scrollToId,
  slots,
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
  enableActionSheet,
}: Props) {
  const segments: string[] = useSegments();
  const from = segments[2] ?? "(home)";
  const { cards, handlePress, handleLongPress, actionSheet } =
    useItemCardBehavior({
      items,
      cards: providedCards,
      kind,
      cardWidth: IMAGE_WIDTH[kind],
      useEpisodePoster,
      showParentTitle,
      selectedId,
      onPressItem,
      onPressId,
      onLongPressItem,
      onLongPressId,
      enableActionSheet,
    });
  const models = useMemo(() => {
    const itemById = new Map(items?.map((item) => [item.Id, item]));
    return cards.map((card) => {
      const item = itemById.get(card.id);
      return { card, model: modelOf(card, item && routeOf(item, from)) };
    });
  }, [cards, items, from]);
  const end = useReached(loadingMore ? undefined : onEndReached);

  const isEmpty = models.length === 0;
  if (hideIfEmpty && isEmpty && !loading) return null;

  const shape = kind === "portrait" ? "poster" : "continue";
  const press =
    onPressItem || onPressId
      ? (card: CardModel) => handlePress(card.id)
      : undefined;
  const menu = handleLongPress
    ? (card: CardModel) => handleLongPress(card.id)
    : undefined;
  const start = scrollToId
    ? models.findIndex(({ card }) => card.id === scrollToId)
    : -1;

  return (
    <section className={css.row}>
      {header ??
        (title ? (
          <header className={css.header}>
            <h2>{title}</h2>
            {headerAccessory}
            {onPressSeeAll && seeAllLabel ? (
              <button type='button' disabled={loading} onClick={onPressSeeAll}>
                {seeAllLabel}
              </button>
            ) : null}
          </header>
        ) : null)}
      {loading ? (
        <WebStrip count={SKELETON_CARDS}>
          {Array.from({ length: SKELETON_CARDS }, (_, index) => (
            <WebCardSkeleton key={index} shape={shape} />
          ))}
        </WebStrip>
      ) : isEmpty ? (
        emptyText ? (
          <p className={css.empty}>{emptyText}</p>
        ) : null
      ) : (
        <WebStrip count={models.length} start={start < 0 ? undefined : start}>
          {models.map(({ card, model }) => (
            <div
              key={card.id}
              className={`${css.cell} ${card.dimmed ? css.dimmed : ""}`}
            >
              <WebCard
                card={model}
                shape={shape}
                onPress={press}
                onMenu={menu}
              />
              {slots?.overlay?.(card)}
              {slots?.footer?.(card)}
            </div>
          ))}
          {onEndReached ? <div ref={end} className={css.end} /> : null}
        </WebStrip>
      )}
      {actionSheet}
    </section>
  );
}
