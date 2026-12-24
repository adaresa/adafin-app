import { memo } from "react";
import { SectionHeader } from "@/design/components/SectionHeader";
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
  if (cards.length === 0) return null;
  return (
    <section aria-label={title}>
      <SectionHeader title={title} count={count} onSeeAll={onSeeAll} />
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
    <section className={css.placeholder} aria-hidden>
      <span className={css.heading} />
      <div className={css.loading}>
        {Array.from({ length: SKELETON_CARDS }, (_, i) => (
          <WebCardSkeleton key={i} shape={shape} />
        ))}
      </div>
    </section>
  );
}
