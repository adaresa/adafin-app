import { CardImage, useAdmittedSource } from "@/design/components/CardImage";
import type { DetailHeroProps } from "./DetailHero";
import css from "./DetailHero.module.css";

/** A title's top in a browser: the artwork across the window, its poster and name at the foot of it. */
export function DetailHero({
  backdrop,
  poster,
  eyebrow,
  title,
  meta,
  onPosterPress,
  posterAccessibilityLabel,
}: DetailHeroProps) {
  const blurred = !backdrop?.uri;
  const { source } = useAdmittedSource(backdrop?.uri ? backdrop : poster);
  return (
    <header className={`${css.hero} ${blurred ? css.low : ""}`}>
      {source ? (
        <img
          className={blurred ? css.blur : css.art}
          src={source.uri}
          alt=''
          aria-hidden
        />
      ) : null}
      <div className={css.shade} />
      <div className={css.identity}>
        <button
          type='button'
          className={css.poster}
          disabled={!onPosterPress}
          aria-label={posterAccessibilityLabel ?? title}
          onClick={onPosterPress}
        >
          <CardImage image={poster} placeholder={title} />
        </button>
        <div>
          <p className={css.eyebrow}>{eyebrow}</p>
          <h1 className={css.title}>{title}</h1>
          <p className={css.meta}>{meta.filter(Boolean).join("  ·  ")}</p>
        </div>
      </div>
    </header>
  );
}
