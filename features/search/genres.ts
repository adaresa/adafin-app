// Browse by genre: Seerr's movie and show genres as tiles, each opening a
// grid of that genre's titles in the order chosen.
import { genreColorMap } from "@/features/seerr/data";
import { DiscoverSliderType, MediaType } from "@/features/seerr/types";

export type GenreMedia = MediaType.MOVIE | MediaType.TV;

/** The tile's artwork: a backdrop in the genre's duotone, as Seerr's web app draws it. */
export const genreTileImageSize = (genreId: number): string => {
  const [from, to] = genreColorMap[genreId] ?? genreColorMap[0];
  return `w780_filter(duotone,${from},${to})`;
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

/** A studio's films or a network's shows, on the route upstream's TV rows use. */
export const searchCompanyHref = (
  media: GenreMedia,
  company: { id: number; name: string; image: string },
) =>
  ({
    pathname: "/(auth)/(tabs)/(search)/seerr/company/[companyId]",
    params: {
      companyId: String(company.id),
      name: company.name,
      image: company.image,
      type: String(
        media === MediaType.MOVIE
          ? DiscoverSliderType.STUDIOS
          : DiscoverSliderType.NETWORKS,
      ),
    },
  }) as const;

/** A company route's `type` param: networks are shows', studios films'. */
export const companyMediaOf = (
  type: string | number | undefined,
): GenreMedia =>
  Number(type) === DiscoverSliderType.NETWORKS ? MediaType.TV : MediaType.MOVIE;
