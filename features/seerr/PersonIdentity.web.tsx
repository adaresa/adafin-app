import { useTranslation } from "react-i18next";
import { ClampedText } from "@/features/detail/ClampedText";
import page from "@/features/detail/PersonPage.module.css";
import { Portrait } from "@/features/detail/Portrait";
import { usePageTitle } from "@/features/shell/usePageTitle";
import type { PersonIdentityProps } from "./PersonIdentity";
import css from "./PersonIdentity.module.css";

export type { PersonIdentityProps } from "./PersonIdentity";

/** Who someone is, in a browser, drawn like a person in the library. */
export function PersonIdentity({
  photo,
  name,
  born,
  biography,
}: PersonIdentityProps) {
  const { t } = useTranslation();
  usePageTitle(name);
  return (
    <div className={css.identity}>
      <header className={page.header}>
        <Portrait classes={page.face} name={name} uri={photo} />
        <div className={page.words}>
          <h1 className={page.name}>{name ?? "\u00a0"}</h1>
          {born ? <p className={page.facts}>{born}</p> : null}
          {biography ? (
            <div className={page.biography}>
              <ClampedText text={biography.trim()} lines={4} />
            </div>
          ) : null}
        </div>
      </header>
      <h2 className={page.title}>{t("item_card.appeared_in")}</h2>
    </div>
  );
}
