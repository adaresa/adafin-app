import type { Href } from "expo-router";
import { aspect } from "@/design/space";
import type { CardImage, CardModel } from "@/utils/media/cardModel";
import type { CardData } from "./CardData";

/** A row's or grid's card as `WebCard`, the browser's one card, draws it: without the third line and the live mark, which it has no place for. */
export const cardModelOf = (card: CardData, route?: Href): CardModel => {
  const unplayed = card.unplayedCount ?? 0;
  const badge =
    card.badgeLabel ??
    (unplayed >= 1000 ? "1k+" : unplayed > 0 ? `${unplayed}` : undefined);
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
      newCount: badge ? 1 : 0,
      newLabel: badge,
      downloaded: false,
      finished: false,
    },
    route,
    accessibilityLabel: [card.title, card.subtitle].filter(Boolean).join(", "),
  };
};
