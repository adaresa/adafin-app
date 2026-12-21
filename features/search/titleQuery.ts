// What a page of films or shows asks Seerr's discover: all of them, or one
// genre's, studio's or network's, in an order and narrowed by the filters.
import { MediaType } from "@/features/seerr/types";
import type { GenreMedia } from "./genres";

export const TITLE_SORTS = ["popular", "top_rated", "newest"] as const;
export type TitleSort = (typeof TITLE_SORTS)[number];

export const PERIODS = [
  "any",
  "2020",
  "2010",
  "2000",
  "1990",
  "older",
] as const;
export type Period = (typeof PERIODS)[number];

/** Original languages, as TMDB spells them. */
export const LANGUAGES = [
  "any",
  "en",
  "ko",
  "ja",
  "zh",
  "es",
  "fr",
  "de",
  "et",
] as const;
export type Language = (typeof LANGUAGES)[number];

export interface TitleFilters {
  period: Period;
  language: Language;
}

export const NO_FILTERS: TitleFilters = {
  period: "any",
  language: "any",
};

export const filtered = (filters: TitleFilters): boolean =>
  filters.period !== "any" || filters.language !== "any";

/** Whose titles: none of them is every film or show. */
export interface TitleScope {
  genre?: string;
  studio?: string;
  network?: string;
}

/**
 * Below this many votes TMDB's best rated are obscure titles with three 10s;
 * Seerr's own top rated asks the same.
 */
export const TOP_RATED_MIN_VOTES = 200;

const FIRST_DECADE = 1990;

const periodDates = (period: Period): { from?: string; to?: string } => {
  if (period === "any") return {};
  if (period === "older") return { to: `${FIRST_DECADE - 1}-12-31` };
  return { from: `${period}-01-01`, to: `${Number(period) + 9}-12-31` };
};

/**
 * "Newest" stops at today, or it opens on titles announced for years from now.
 */
export const titleQuery = (
  media: GenreMedia,
  scope: TitleScope,
  sort: TitleSort,
  filters: TitleFilters = NO_FILTERS,
  now: Date = new Date(),
): Record<string, string | number> => {
  const movie = media === MediaType.MOVIE;
  const query: Record<string, string | number> = { ...scope };
  const { from, to } = periodDates(filters.period);
  let until = to;
  if (sort === "newest") {
    const today = now.toISOString().split("T")[0];
    until = to && to < today ? to : today;
    query.sortBy = movie ? "primary_release_date.desc" : "first_air_date.desc";
  } else {
    query.sortBy =
      sort === "top_rated" ? "vote_average.desc" : "popularity.desc";
  }
  if (from) query[movie ? "primaryReleaseDateGte" : "firstAirDateGte"] = from;
  if (until) query[movie ? "primaryReleaseDateLte" : "firstAirDateLte"] = until;
  if (sort === "top_rated") query.voteCountGte = TOP_RATED_MIN_VOTES;
  if (filters.language !== "any") query.language = filters.language;
  return query;
};
