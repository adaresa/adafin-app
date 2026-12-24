import { memo, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { tide } from "@/design/colors";
import { CardImage } from "@/design/components/CardImage";
import { TideIcon } from "@/design/components/TideIcon";
import { sizes } from "@/design/space";
import type { CardModel } from "@/utils/media/cardModel";
import type { HomeRowProps, HomeRowShape } from "./HomeRow";
import css from "./HomeRow.module.css";

const WIDTH: Record<HomeRowShape, number> = {
  continue: sizes.continueWidth,
  poster: sizes.posterWidth,
};
const SKELETON_CARDS = 8;

function Card({
  card,
  shape,
  width,
  onPress,
}: {
  card: CardModel;
  shape: HomeRowShape;
  width: number;
  onPress?: (card: CardModel) => void;
}) {
  const { progress, badges } = card;
  const wide = shape === "continue";
  const detail = wide
    ? [progress?.where, progress?.left].filter(Boolean).join(" · ")
    : (card.subtitle ?? card.mediaLabel);
  return (
    <button
      type='button'
      className={css.card}
      style={{ width }}
      aria-label={card.accessibilityLabel}
      onClick={() => onPress?.(card)}
    >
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
        {progress && progress.fraction > 0 ? (
          <span className={css.track}>
            <span style={{ width: `${progress.fraction * 100}%` }} />
          </span>
        ) : null}
      </span>
      <span className={css.name}>{card.title}</span>
      <span className={css.detail}>{detail}</span>
    </button>
  );
}

/** A row of cards in a browser: arrows at its ends while the pointer is over it. */
export const HomeRow = memo(function HomeRow({
  title,
  count,
  cards,
  shape,
  width,
  onPress,
  onSeeAll,
}: HomeRowProps) {
  const { t } = useTranslation();
  const row = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState({ start: true, end: true });
  const look = useCallback(() => {
    const el = row.current;
    if (!el) return;
    setEnds({
      start: el.scrollLeft < 8,
      end: el.scrollLeft + el.clientWidth > el.scrollWidth - 8,
    });
  }, []);
  useEffect(look, [look, cards.length]);
  const turn = (by: 1 | -1) =>
    row.current?.scrollBy({
      left: by * row.current.clientWidth * 0.8,
      behavior: "smooth",
    });
  if (cards.length === 0) return null;
  return (
    <section className={css.row}>
      <header className={css.header}>
        <h2>{title}</h2>
        {count ? <span>{count}</span> : null}
        {onSeeAll ? (
          <button type='button' onClick={onSeeAll}>
            {t("adafin.design.see_all")}
          </button>
        ) : null}
      </header>
      <div className={css.strip}>
        <div ref={row} className={css.cards} onScroll={look}>
          {cards.map((card) => (
            <Card
              key={card.id}
              card={card}
              shape={shape}
              width={width ? Math.round(width * 1.4) : WIDTH[shape]}
              onPress={onPress}
            />
          ))}
        </div>
        {ends.start ? null : (
          <button
            type='button'
            className={`${css.arrow} ${css.back}`}
            aria-label={t("player.previous_item")}
            onClick={() => turn(-1)}
          >
            <TideIcon name='chevronLeft' size={28} color={tide.text} />
          </button>
        )}
        {ends.end ? null : (
          <button
            type='button'
            className={`${css.arrow} ${css.on}`}
            aria-label={t("player.next_item")}
            onClick={() => turn(1)}
          >
            <TideIcon name='chevronRight' size={28} color={tide.text} />
          </button>
        )}
      </div>
    </section>
  );
});

export function HomeRowSkeleton({ shape }: { shape: HomeRowShape }) {
  const width = WIDTH[shape];
  return (
    <section className={css.row} aria-hidden>
      <div className={css.cards}>
        {Array.from({ length: SKELETON_CARDS }, (_, i) => (
          <span
            key={i}
            className={css.block}
            style={{ width, aspectRatio: shape === "poster" ? "2/3" : "16/9" }}
          />
        ))}
      </div>
    </section>
  );
}
