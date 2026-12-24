import type { BaseItemPerson } from "@jellyfin/sdk/lib/generated-client/models";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { WebLink } from "@/features/shell/WebLink";
import { useCreditLines } from "@/hooks/useCastCrew";
import css from "./ItemCredits.module.css";

/** Who made it, in a browser: the credits side by side, each name a link. */
export function ItemCredits({ people }: { people?: BaseItemPerson[] | null }) {
  const { t } = useTranslation();
  const lines = useCreditLines(people);
  if (lines.length === 0) return null;
  return (
    <dl className={css.credits}>
      {lines.map((line) => (
        <div key={line.kind}>
          <dt>
            {t(`item_card.credits.${line.kind}`, { count: line.people.length })}
          </dt>
          <dd>
            {line.people.map(({ id, name }, index) => (
              <Fragment key={id ?? name}>
                {index > 0 ? ", " : null}
                {id ? (
                  <WebLink
                    href={{
                      pathname: "/persons/[personId]",
                      params: { personId: id },
                    }}
                  >
                    {name}
                  </WebLink>
                ) : (
                  name
                )}
              </Fragment>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}
