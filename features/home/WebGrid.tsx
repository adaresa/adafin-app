import { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useReached } from "@/hooks/useReached";
import type { CardModel } from "@/utils/media/cardModel";
import { WebCard, WebCardSkeleton } from "./WebCard";
import css from "./WebGrid.module.css";

/** A cell is at most about this wide (`WebGrid.module.css`): what its poster is asked for. */
export const GRID_POSTER_WIDTH = 208;
const SKELETON_CARDS = 24;

interface WebGridProps {
  cards: CardModel[];
  /** Fetches the next titles; undefined when there are none. */
  onEnd?: () => void;
  /** The next titles couldn't be fetched: they are asked for again by the user, not by the grid. */
  failed?: boolean;
  /** Dimmed: the titles of the choice before, until the new ones arrive. */
  waiting?: boolean;
  onPress?: (card: CardModel) => void;
  onMenu?: (card: CardModel) => void;
}

/** Posters in as many columns as the window has room for. */
export function WebGrid({
  cards,
  onEnd,
  failed = false,
  waiting,
  onPress,
  onMenu,
}: WebGridProps) {
  const latest = useRef(onEnd);
  useEffect(() => {
    latest.current = onEnd;
  });
  const { t } = useTranslation();
  const more = onEnd !== undefined && !failed;
  const count = cards.length;
  // New only once a page has come: `useReached` asks again for each new one.
  const fetchMore = useCallback(() => latest.current?.(), [count]);
  const end = useReached(more ? fetchMore : undefined);
  return (
    <>
      <div className={`${css.grid} ${waiting ? css.waiting : ""}`}>
        {cards.map((card) => (
          <WebCard
            key={card.id}
            card={card}
            shape='poster'
            fill
            onPress={onPress}
            onMenu={onMenu}
          />
        ))}
      </div>
      <div ref={end} className={onEnd ? css.end : ""}>
        {failed ? (
          <p className={css.failed} role='status'>
            {t("adafin.watch.more_failed")}
            <button type='button' onClick={onEnd}>
              {t("home.retry")}
            </button>
          </p>
        ) : null}
      </div>
    </>
  );
}

export function WebGridSkeleton() {
  return (
    <div className={css.grid} aria-hidden>
      {Array.from({ length: SKELETON_CARDS }, (_, index) => (
        <WebCardSkeleton key={index} shape='poster' fill />
      ))}
    </div>
  );
}
