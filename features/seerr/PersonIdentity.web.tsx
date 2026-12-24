import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import { usePageTitle } from "@/features/shell/usePageTitle";
import type { PersonIdentityProps } from "./PersonIdentity";
import css from "./PersonIdentity.module.css";

export type { PersonIdentityProps } from "./PersonIdentity";

/** Who someone is, in a browser: the photo beside the words. */
export function PersonIdentity({
  photo,
  name,
  born,
  biography,
}: PersonIdentityProps) {
  usePageTitle(name);
  return (
    <header className={css.identity}>
      <span className={css.photo}>
        {photo ? (
          <img src={photo} alt='' />
        ) : (
          <TideIcon name='person' size={56} color={tide.text3} />
        )}
      </span>
      <div className={css.words}>
        <h1>{name ?? "\u00a0"}</h1>
        {born ? <p className={css.born}>{born}</p> : null}
        {biography ? <p className={css.biography}>{biography}</p> : null}
      </div>
    </header>
  );
}
