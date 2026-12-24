import type { Href } from "expo-router";
import { useTranslation } from "react-i18next";
import { SectionHeader } from "@/design/components/SectionHeader";
import css from "@/features/detail/CastAndCrew.module.css";
import { Portrait } from "@/features/detail/Portrait";
import { WebStrip } from "@/features/home/WebStrip";
import { seerrTabGroup } from "@/features/seerr/navigation";
import type { MovieDetails, TvDetails } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import { WebLink } from "@/features/shell/WebLink";
import { useTabGroup } from "@/hooks/useTabGroup";
import { SEERR_POSTER_SIZE } from "@/utils/media/fromSeerr";

/** As wide as the faces of a title in the library. */
const FACE_WIDTH = 124;

/** The cast of a title to request, drawn like the library's; a face opens the person. */
export default function Cast({
  details,
}: {
  details?: MovieDetails | TvDetails;
}) {
  const { t } = useTranslation();
  const { seerrApi } = useSeerr();
  const from = seerrTabGroup(useTabGroup());
  const cast = details?.credits?.cast;
  if (!cast?.length || !from) return null;
  return (
    <section>
      <SectionHeader title={t("seerr.cast")} />
      <WebStrip count={cast.length}>
        {cast.map((person, index) => (
          <WebLink
            // One person can play two parts.
            key={`${person.id}-${index}`}
            href={`/(auth)/(tabs)/${from}/seerr/person/${person.id}` as Href}
            classes={css.person}
            style={{ width: FACE_WIDTH }}
          >
            <Portrait
              classes={css.face}
              name={person.name}
              uri={
                person.profilePath
                  ? seerrApi?.imageProxy(person.profilePath, SEERR_POSTER_SIZE)
                  : undefined
              }
            />
            <span className={css.name}>{person.name}</span>
            {person.character ? (
              <span className={css.role} title={person.character}>
                {person.character}
              </span>
            ) : null}
          </WebLink>
        ))}
      </WebStrip>
    </section>
  );
}
