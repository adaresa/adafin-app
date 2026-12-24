import type { ReactNode } from "react";
import css from "./WebSection.module.css";

/** A part of Search in a browser: its heading, and what it holds. */
export function WebSection({
  title,
  count,
  caption,
  action,
  children,
}: {
  title: string;
  count?: number;
  caption?: string;
  /** Beside the title: See all, Clear. */
  action?: { label: string; onPress: () => void };
  children: ReactNode;
}) {
  return (
    <section className={css.section} aria-label={title}>
      <header className={css.header}>
        <h2>
          {title}
          {count ? <span className={css.count}>{count}</span> : null}
        </h2>
        {action ? (
          <button type='button' className={css.action} onClick={action.onPress}>
            {action.label}
          </button>
        ) : null}
        {caption ? <p className={css.caption}>{caption}</p> : null}
      </header>
      {children}
    </section>
  );
}

/** More of a section that shows only its first rows. */
export function WebShowAll({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <button type='button' className={css.showAll} onClick={onPress}>
      {label}
    </button>
  );
}
