import type React from "react";
import { useTranslation } from "react-i18next";
import { TVPersonCard } from "@/components/tv/TVPersonCard";
import { TVSeerrPosterCard } from "@/components/tv/TVSeerrPosterCard";
import { TVSeerrRow } from "@/features/seerr/discover/TVSeerrRow";
import type {
  MovieResult,
  PersonResult,
  TvResult,
} from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";

const keyOf = (item: { id: number }) => String(item.id);

export interface TVSeerrSearchResultsProps {
  movieResults: MovieResult[];
  tvResults: TvResult[];
  personResults: PersonResult[];
  onMoviePress: (item: MovieResult) => void;
  onTvPress: (item: TvResult) => void;
  onPersonPress: (item: PersonResult) => void;
}

/**
 * What Seerr found. None asks for the focus: it would take it from the search
 * field on every keystroke.
 */
export const TVSeerrSearchResults: React.FC<TVSeerrSearchResultsProps> = ({
  movieResults,
  tvResults,
  personResults,
  onMoviePress,
  onTvPress,
  onPersonPress,
}) => {
  const { t } = useTranslation();
  const { seerrApi } = useSeerr();
  return (
    <>
      {movieResults.length > 0 ? (
        <TVSeerrRow
          title={t("search.request_movies")}
          data={movieResults}
          keyExtractor={keyOf}
          renderItem={(item) => (
            <TVSeerrPosterCard item={item} onPress={() => onMoviePress(item)} />
          )}
        />
      ) : null}
      {tvResults.length > 0 ? (
        <TVSeerrRow
          title={t("search.request_series")}
          data={tvResults}
          keyExtractor={keyOf}
          renderItem={(item) => (
            <TVSeerrPosterCard item={item} onPress={() => onTvPress(item)} />
          )}
        />
      ) : null}
      {personResults.length > 0 ? (
        <TVSeerrRow
          title={t("search.actors")}
          data={personResults}
          keyExtractor={keyOf}
          renderItem={(item) => (
            <TVPersonCard
              name={item.name}
              imageUrl={
                item.profilePath
                  ? seerrApi?.imageProxy(item.profilePath, "w185")
                  : undefined
              }
              onPress={() => onPersonPress(item)}
            />
          )}
        />
      ) : null}
    </>
  );
};
