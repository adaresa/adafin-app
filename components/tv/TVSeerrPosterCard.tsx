import { memo, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { TVMediaCard } from "@/components/tv/TVMediaCard";
import { useScaledTVSizes } from "@/constants/TVSizes";
import type { SeerrTitle } from "@/features/search/model";
import { seerrShelfCards } from "@/features/search/resultRows";
import type {
  MovieDetails,
  MovieResult,
  PersonCreditCast,
  TvDetails,
  TvResult,
} from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";

export interface TVSeerrPosterCardProps {
  /** A search or Discover result, a person's role, or details with a type. */
  item:
    | MovieResult
    | TvResult
    | PersonCreditCast
    | ((MovieDetails | TvDetails) & { mediaType: "movie" | "tv" });
  onPress: () => void;
  /** Among films and shows alike: says which it is. */
  mixed?: boolean;
  /** Its year before that: where one name can stand for many. */
  dated?: boolean;
  /** A row's own size when left out. */
  width?: number;
  hasTVPreferredFocus?: boolean;
}

/** A Seerr title's poster; under its name, where its request stands or its year and rating. */
export const TVSeerrPosterCard = memo(function TVSeerrPosterCard({
  item,
  onPress,
  mixed = false,
  dated,
  width,
  hasTVPreferredFocus = false,
}: TVSeerrPosterCardProps) {
  const { t } = useTranslation();
  const { seerrApi } = useSeerr();
  const { posters } = useScaledTVSizes();
  const card = useMemo(
    () =>
      seerrShelfCards([item as SeerrTitle], t, seerrApi, mixed, dated).cards[0],
    [item, t, seerrApi, mixed, dated],
  );
  return (
    <TVMediaCard
      card={card}
      shape='poster'
      width={width ?? posters.poster}
      onPress={onPress}
      hasTVPreferredFocus={hasTVPreferredFocus}
    />
  );
});
