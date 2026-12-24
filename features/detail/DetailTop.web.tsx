import type { DetailTopProps } from "./DetailTop";
import css from "./DetailTop.module.css";

/** The top of a title's page in a browser: everything you decide by, over the artwork, without scrolling. */
export function DetailTop({
  hero,
  primary,
  actions,
  overview,
  ratings,
}: DetailTopProps) {
  return (
    // The hero's stylesheet reads the attribute: on its own it is a block above the page.
    <section className={css.top} data-detail-top>
      {hero}
      {ratings}
      {overview}
      <div className={css.controls}>
        {primary}
        {actions}
      </div>
    </section>
  );
}
