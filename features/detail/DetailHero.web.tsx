import { CardImage, useAdmittedSource } from "@/design/components/CardImage";
import { usePageTitle } from "@/features/shell/usePageTitle";
import type { DetailHeroProps } from "./DetailHero";
import css from "./DetailHero.module.css";

/**
 * A title's name over its artwork in a browser. Inside `DetailTop` the picture
 * runs behind all of the top. The poster shows only where there is no wide
 * picture, blurred behind it; without either, the title stands alone.
 */
export function DetailHero({
  backdrop,
  poster,
  eyebrow,
  title,
  meta,
  onPosterPress,
  posterAccessibilityLabel,
}: DetailHeroProps) {
  usePageTitle(title);
  const wide = Boolean(backdrop?.uri);
  const { source, failed, setFailed } = useAdmittedSource(
    backdrop?.uri ? backdrop : poster,
  );
  const [first, ...rest] = meta.filter(Boolean);
  return (
    <header className={`${css.hero} ${wide ? "" : css.low}`}>
      <div className={css.picture} aria-hidden>
        {source && !failed ? (
          <img
            key={source.uri}
            className={wide ? css.art : css.blur}
            src={source.uri}
            alt=''
            onError={() => setFailed(true)}
          />
        ) : null}
        <div className={css.shade} />
      </div>
      <div className={css.identity}>
        {wide || !poster?.uri ? null : (
          <div className={css.poster}>
            <CardImage image={poster} placeholder={title} />
          </div>
        )}
        <div className={css.words}>
          <p className={css.eyebrow}>{eyebrow}</p>
          <h1 className={css.title}>{title}</h1>
          <p className={css.meta}>
            {/* An episode's first word is its show, and leads there. */}
            {onPosterPress ? (
              <button
                type='button'
                className={css.link}
                aria-label={posterAccessibilityLabel}
                onClick={onPosterPress}
              >
                {first}
              </button>
            ) : (
              first
            )}
            {rest.map((part) => `  ·  ${part}`)}
          </p>
        </div>
      </div>
    </header>
  );
}
