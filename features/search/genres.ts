// Browse by genre: Seerr's movie and show genres as tiles, each opening a
// grid of that genre's titles in the order chosen.
import { genreColorMap } from "@/features/seerr/data";
import { DiscoverSliderType, MediaType } from "@/features/seerr/types";

export type GenreMedia = MediaType.MOVIE | MediaType.TV;

export type GenreSort = "popular" | "top_rated" | "newest";

export const GENRE_SORTS: readonly GenreSort[] = [
  "popular",
  "top_rated",
  "newest",
];

/**
 * Below this many votes TMDB's best rated are obscure titles with three 10s;
 * Seerr's own top rated asks the same.
 */
export const TOP_RATED_MIN_VOTES = 200;

/** The tile's artwork: a backdrop in the genre's duotone, as Seerr's web app draws it. */
export const genreTileImageSize = (genreId: number): string => {
  const [from, to] = genreColorMap[genreId] ?? genreColorMap[0];
  return `w780_filter(duotone,${from},${to})`;
};

const today = (now: Date) => now.toISOString().split("T")[0];

/**
 * The discover query for a genre page in one order. "Newest" stops at today,
 * or it opens on titles announced for years from now.
 */
export const genreQuery = (
  media: GenreMedia,
  genreId: string,
  sort: GenreSort,
  now: Date = new Date(),
): Record<string, string | number> => {
  const movie = media === MediaType.MOVIE;
  switch (sort) {
    case "top_rated":
      return {
        genre: genreId,
        sortBy: "vote_average.desc",
        voteCountGte: TOP_RATED_MIN_VOTES,
      };
    case "newest":
      return movie
        ? {
            genre: genreId,
            sortBy: "primary_release_date.desc",
            primaryReleaseDateLte: today(now),
          }
        : {
            genre: genreId,
            sortBy: "first_air_date.desc",
            firstAirDateLte: today(now),
          };
    default:
      return { genre: genreId, sortBy: "popularity.desc" };
  }
};

/** The slider type upstream's genre routes and TV pages read. */
export const genreSliderType = (media: GenreMedia): DiscoverSliderType =>
  media === MediaType.MOVIE
    ? DiscoverSliderType.MOVIE_GENRES
    : DiscoverSliderType.TV_GENRES;

/** A route's `type` param (a number in a string) back to a medium. */
export const genreMediaOf = (type: string | number | undefined): GenreMedia =>
  Number(type) === DiscoverSliderType.MOVIE_GENRES
    ? MediaType.MOVIE
    : MediaType.TV;

/** Spelled with the group so a push from outside the tabs lands in Search. */
export const searchGenreHref = (
  media: GenreMedia,
  genre: { id: number; name: string },
) =>
  ({
    pathname: "/(auth)/(tabs)/(search)/seerr/genre/[genreId]",
    params: {
      genreId: String(genre.id),
      name: genre.name,
      type: String(genreSliderType(media)),
    },
  }) as const;
