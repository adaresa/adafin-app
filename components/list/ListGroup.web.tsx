import type { ReactNode } from "react";
import "@/web/theme";
import css from "./list.module.css";

interface Props {
  title?: string | null;
  /** A line under the group; a string is drawn as a quiet hint. */
  description?: ReactNode;
  children?: ReactNode;
}

/** A card of rows with hairlines between them. */
export function ListGroup({ title, description, children }: Props) {
  return (
    <section>
      {title ? <h2 className={css.title}>{title}</h2> : null}
      <div className={css.card}>{children}</div>
      {description ? (
        <div className={css.description}>{description}</div>
      ) : null}
    </section>
  );
}
