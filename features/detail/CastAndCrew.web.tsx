import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { SectionHeader } from "@/design/components/SectionHeader";
import { WebStrip } from "@/features/home/WebStrip";
import { WebLink } from "@/features/shell/WebLink";
import { useCastCrew } from "@/hooks/useCastCrew";
import { apiAtom } from "@/utils/atoms/api";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import css from "./CastAndCrew.module.css";
import { Portrait } from "./Portrait";

const FACE_WIDTH = 124;

/** The people of a title in a browser: round portraits with a name and a role. */
export function CastAndCrew({
  item,
  loading,
}: {
  item?: BaseItemDto | null;
  loading?: boolean;
}) {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const people = useCastCrew(item?.People, { labelRoles: true });
  if (people.length === 0) {
    return loading ? <div className={css.pending} aria-hidden /> : null;
  }
  return (
    <section>
      <SectionHeader title={t("item_card.cast_and_crew")} />
      <WebStrip count={people.length}>
        {people.map((person) => (
          <WebLink
            key={person.Id}
            href={{
              pathname: "/persons/[personId]",
              params: { personId: person.Id },
            }}
            classes={css.person}
            style={{ width: FACE_WIDTH }}
          >
            <Portrait
              classes={css.face}
              name={person.Name}
              uri={getItemImageUrl(api, person, "primary", {
                width: FACE_WIDTH,
              })}
            />
            <span className={css.name}>{person.Name}</span>
            {person.Role ? (
              <span className={css.role} title={person.Role}>
                {person.Role}
              </span>
            ) : null}
          </WebLink>
        ))}
      </WebStrip>
    </section>
  );
}
