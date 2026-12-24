import { memo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { tide } from "@/design/colors";
import { CardImage } from "@/design/components/CardImage";
import { useCardPress } from "@/design/components/cardParts";
import { TideIcon } from "@/design/components/TideIcon";
import { WebLink } from "@/features/shell/WebLink";
import type { CardModel } from "@/utils/media/cardModel";
import type { HomeRowShape } from "./HomeRow";
import css from "./WebCard.module.css";

export interface WebCardProps {
  card: CardModel;
  /** `poster` is 2:3, `continue` 16:9 with a play mark under the pointer. */
  shape: HomeRowShape;
  /** Fills its place in a grid; otherwise it has a row card's width. */
  fill?: boolean;
  /** Instead of opening the card's page. */
  onPress?: (card: CardModel) => void;
  /** The card's menu: its button shows under the pointer, and a right click opens it too. */
  onMenu?: (card: CardModel) => void;
}

/** The one card of the browser's rows and grids. */
export const WebCard = memo(function WebCard({
  card,
  shape,
  fill = false,
  onPress,
  onMenu,
}: WebCardProps) {
  const { t } = useTranslation();
  const press = useCardPress(card, onPress);
  const { progress, badges } = card;
  const wide = shape === "continue";
  const detail = wide
    ? [progress?.where, progress?.left].filter(Boolean).join(" · ")
    : (card.subtitle ?? card.mediaLabel);
  const fraction = progress?.fraction ?? 0;
  const body: ReactNode = (
    <>
      <span className={css.image}>
        <CardImage
          image={wide ? card.wide : card.poster}
          placeholder={card.title}
        />
        {wide ? (
          <span className={css.play}>
            <TideIcon
              name={card.mediaKind === "manhwa" ? "read" : "play"}
              size={26}
              color={tide.text}
            />
          </span>
        ) : null}
        {badges.newCount > 0 && badges.newLabel ? (
          <span className={css.badge}>{badges.newLabel}</span>
        ) : null}
        {fraction > 0 && fraction < 1 ? (
          <span className={css.track}>
            <span style={{ width: `${fraction * 100}%` }} />
          </span>
        ) : null}
      </span>
      <span className={css.name} title={card.title}>
        {card.title}
      </span>
      <span className={css.detail}>{detail}</span>
    </>
  );

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the right click is a second way to the menu's button
    <div
      className={`${css.card} ${fill ? "" : wide ? css.wide : css.poster}`}
      onContextMenu={
        onMenu
          ? (event) => {
              event.preventDefault();
              onMenu(card);
            }
          : undefined
      }
    >
      {card.route ? (
        <WebLink
          href={card.route}
          classes={css.press}
          aria-label={card.accessibilityLabel}
          onPress={press}
        >
          {body}
        </WebLink>
      ) : press ? (
        <button
          type='button'
          className={css.press}
          aria-label={card.accessibilityLabel}
          onClick={press}
        >
          {body}
        </button>
      ) : (
        <div className={css.still}>{body}</div>
      )}
      {onMenu ? (
        <button
          type='button'
          className={css.more}
          aria-label={`${t("adafin.detail.more_options")}: ${card.title}`}
          onClick={() => onMenu(card)}
        >
          <TideIcon name='more' size={20} color={tide.text} />
        </button>
      ) : null}
    </div>
  );
});

/** A card's place while it loads. */
export function WebCardSkeleton({
  shape,
  fill = false,
}: {
  shape: HomeRowShape;
  fill?: boolean;
}) {
  const wide = shape === "continue";
  return (
    <span
      className={`${css.card} ${fill ? "" : wide ? css.wide : css.poster}`}
      aria-hidden
    >
      <span
        className={css.block}
        style={{ aspectRatio: wide ? "16/9" : "2/3" }}
      />
      <span className={css.line} />
      <span className={`${css.line} ${css.short}`} />
    </span>
  );
}
