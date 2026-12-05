import {
  MediaType,
  type MovieDetails,
  type MovieResult,
  type PersonCreditCast,
  type TvDetails,
  type TvResult,
} from "./types";

type Media =
  | MovieResult
  | TvResult
  | MovieDetails
  | TvDetails
  | PersonCreditCast;

// Details carry no `mediaType`; a person's result carries "person".
export const isMovieOrTvResult = (
  item: unknown,
): item is MovieResult | TvResult =>
  typeof item === "object" &&
  item !== null &&
  "mediaType" in item &&
  (item.mediaType === MediaType.MOVIE || item.mediaType === MediaType.TV);

// Details by a film's title against a series' name: `mediaInfo` only exists
// once Seerr knows the title.
export const mediaTypeOf = (item?: Media): MediaType | undefined => {
  if (!item) return undefined;
  if (isMovieOrTvResult(item)) return item.mediaType;
  return "title" in item ? MediaType.MOVIE : MediaType.TV;
};

export const titleOf = (item?: Media): string | undefined => {
  if (!item) return undefined;
  return mediaTypeOf(item) === MediaType.MOVIE
    ? (item as MovieResult | MovieDetails).title
    : (item as TvResult | TvDetails).name;
};

export const yearOf = (item?: Media): number | undefined => {
  if (!item) return undefined;
  const date =
    mediaTypeOf(item) === MediaType.MOVIE
      ? (item as MovieResult | MovieDetails).releaseDate
      : (item as TvResult | TvDetails).firstAirDate;
  return date ? new Date(date).getFullYear() : undefined;
};
