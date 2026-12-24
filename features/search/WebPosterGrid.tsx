import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { WebCardSkeleton } from "@/features/home/WebCard";
import type { CardModel } from "@/utils/media/cardModel";
import css from "./WebPosterGrid.module.css";
import { WebRequestCard } from "./WebRequestCard";

const SKELETON_ROWS = 3;

export interface WebPosterGridProps {
  cards: CardModel[];
  onPress?: (card: CardModel) => void;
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
  rows,
  more,
}: WebPosterGridProps) {
  const { grid, columns } = useColumns();
  const shown = rows ? cards.slice(0, rows * columns) : cards;
  return (
    <>
      <div ref={grid} className={css.grid}>
        {shown.map((card) => (
          <WebRequestCard key={card.id} card={card} fill onPress={onPress} />
        ))}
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
