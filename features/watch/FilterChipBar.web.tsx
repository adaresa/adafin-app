import { Fragment, type ReactNode } from "react";
import css from "./FilterChipBar.module.css";

/** The page's own margins are its gap. */
export const LIST_HEADER_GAP = 0;

/** The buttons over a grid. */
export const FilterChipBar = ({
  items,
}: {
  items: { key: string; component: ReactNode }[];
}) => (
  <div className={css.bar}>
    {items.map(({ key, component }) => (
      <Fragment key={key}>{component}</Fragment>
    ))}
  </div>
);
