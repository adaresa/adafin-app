import { useTranslation } from "react-i18next";
import { WebStrip } from "@/features/home/WebStrip";
import { WebSection } from "@/features/search/WebSection";
import PersonPoster from "@/features/seerr/PersonPoster";
import type { MovieDetails, TvDetails } from "@/features/seerr/types";

export default function Cast({
  details,
}: {
  details?: MovieDetails | TvDetails;
}) {
  const { t } = useTranslation();
  const cast = details?.credits?.cast;
  if (!cast?.length) return null;
  return (
    <WebSection title={t("seerr.cast")}>
      <WebStrip count={cast.length}>
        {cast.map((person, index) => (
          <PersonPoster
            // One person can play two parts.
            key={`${person.id}-${index}`}
            id={String(person.id)}
            posterPath={person.profilePath}
            name={person.name}
            subName={person.character}
          />
        ))}
      </WebStrip>
    </WebSection>
  );
}
