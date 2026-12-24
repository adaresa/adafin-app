import type { TFunction } from "i18next";
import type { MovieDetails, TvDetails } from "@/features/seerr/types";
import { requestRuntime } from "@/utils/media/format";

const GENRES_SHOWN = 3;

/** The line under a title's name: how long it is, and what kind. */
export const seerrFacts = (
  t: TFunction,
  details: MovieDetails | TvDetails | undefined,
  isTv: boolean,
): string[] => {
  if (!details) return [];
  const seasons = (details as TvDetails).numberOfSeasons;
  const minutes = (details as MovieDetails).runtime;
  const length = isTv
    ? seasons && t("adafin.search.season_count", { count: seasons })
    : minutes && requestRuntime(t, minutes);
  const genres = (details.genres ?? [])
    .slice(0, GENRES_SHOWN)
    .map((genre) => genre.name)
    .filter(Boolean)
    .join(", ");
  return [length, genres].filter((fact): fact is string => Boolean(fact));
};
