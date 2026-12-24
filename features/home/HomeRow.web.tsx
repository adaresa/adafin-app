import { memo } from "react";
import { useTranslation } from "react-i18next";
import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import type { HomeRowProps, HomeRowShape } from "./HomeRow";
import css from "./HomeRow.module.css";
import { WebCard, WebCardSkeleton } from "./WebCard";
import { WebStrip } from "./WebStrip";

const SKELETON_CARDS = 12;

/** A row of cards in a browser: arrows at its ends while the pointer is over it. */
export const HomeRow = memo(function HomeRow({
  title,
  count,
  cards,
  shape,
  onPress,
  onLongPress,
  onSeeAll,
}: HomeRowProps) {
  const { t } = useTranslation();
  if (cards.length === 0) return null;
  return (
    <section className={css.row} aria-label={title}>
      <header className={css.header}>
        <h2>
          {onSeeAll ? (
            <button type='button' className={css.all} onClick={onSeeAll}>
              {title}
              {count ? <span className={css.count}>{count}</span> : null}
              <span className={css.see}>
                {t("adafin.design.see_all")}
                <TideIcon
                  name='chevronRight'
                  size={16}
                  color={tide.accentText}
                />
              </span>
            </button>
          ) : (
            <>
              {title}
              {count ? <span className={css.count}>{count}</span> : null}
            </>
          )}
        </h2>
      </header>
      <WebStrip count={cards.length}>
        {cards.map((card) => (
          <WebCard
            key={card.id}
            card={card}
            shape={shape}
            onPress={onPress}
            onMenu={onLongPress}
          />
        ))}
      </WebStrip>
    </section>
  );
});

export function HomeRowSkeleton({ shape }: { shape: HomeRowShape }) {
  return (
    <section className={css.row} aria-hidden>
      <div className={css.header}>
        <span className={css.heading} />
      </div>
      <div className={css.loading}>
        {Array.from({ length: SKELETON_CARDS }, (_, i) => (
          <WebCardSkeleton key={i} shape={shape} />
        ))}
      </div>
    </section>
  );
}
