import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import { WebCard, WebCardSkeleton } from "@/features/home/WebCard";
import type { CardModel } from "@/utils/media/cardModel";
import { type RequestState, requestTone } from "./requestStatus";
import css from "./WebPosterGrid.module.css";

const SKELETON_ROWS = 3;

/** Over a title's poster: where its request stands, or a plus when it can be asked for. */
export type PosterMark = { state: RequestState; label: string } | "add";

export interface WebPosterGridProps {
  cards: CardModel[];
  onPress?: (card: CardModel) => void;
  markOf?: (card: CardModel) => PosterMark | undefined;
  /** Only this many rows, with `more` under them when there are others. */
  rows?: number;
  more?: ReactNode;
}

/** How many columns the grid has at the window's width. */
const useColumns = () => {
  const grid = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(6);
  useLayoutEffect(() => {
    const el = grid.current;
    if (!el) return;
    const count = () =>
      setColumns(getComputedStyle(el).gridTemplateColumns.split(" ").length);
    count();
    const observer = new ResizeObserver(count);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { grid, columns };
};

/** Posters in as many columns as the window has room for. */
export function WebPosterGrid({
  cards,
  onPress,
  markOf,
  rows,
  more,
}: WebPosterGridProps) {
  const { grid, columns } = useColumns();
  const shown = rows ? cards.slice(0, rows * columns) : cards;
  return (
    <>
      <div ref={grid} className={css.grid}>
        {shown.map((card) => {
          const mark = markOf?.(card);
          return (
            <div key={card.id} className={css.cell}>
              <WebCard card={card} shape='poster' fill onPress={onPress} />
              {mark === "add" ? (
                <span className={css.add} aria-hidden>
                  <TideIcon name='add' size={18} color={tide.text} />
                </span>
              ) : mark ? (
                <span
                  className={`${css.mark} ${css[requestTone(mark.state)]}`}
                  aria-hidden
                >
                  {mark.label}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
      {shown.length < cards.length ? more : null}
    </>
  );
}

export function WebPosterGridSkeleton({
  rows = SKELETON_ROWS,
}: {
  rows?: number;
}) {
  const { grid, columns } = useColumns();
  return (
    <div ref={grid} className={css.grid} aria-hidden>
      {Array.from({ length: columns * rows }, (_, index) => (
        <WebCardSkeleton key={index} shape='poster' fill />
      ))}
    </div>
  );
}
