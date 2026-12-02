/**
 * Seerr's films and shows as cards (design brief §4.1): Discover's rows and
 * Search's "Not in your library". A Seerr card has no route: a tap opens the
 * request sheet, which the screen passes as `onPress`.
 */
import type { TFunction } from "i18next";
import { aspect } from "@/design/space";
import {
  MediaType,
  type MovieResult,
  type TvResult,
} from "@/features/seerr/types";
import type { SeerrApi } from "@/features/seerr/useSeerr";
import type { CardModel } from "./cardModel";
import { mediaLabel, spoken } from "./format";

/** TMDB's poster size Seerr's own cards ask for. */
export const SEERR_POSTER_SIZE = "w300_and_h450_face";
/** TMDB's backdrop size for a wide card. */
const SEERR_WIDE_SIZE = "w780";

export type SeerrCardTitle = MovieResult | TvResult;

/** The release year, or undefined for none or an unparseable date. */
export const seerrYear = (title: SeerrCardTitle): string | undefined => {
  const date =
    title.mediaType === MediaType.MOVIE
      ? (title as MovieResult).releaseDate
      : (title as TvResult).firstAirDate;
  const year = date ? new Date(date).getFullYear() : Number.NaN;
  return Number.isFinite(year) ? String(year) : undefined;
};

/** A key unique across films and shows: TMDB ids repeat between them. */
export const seerrKey = (title: Pick<SeerrCardTitle, "mediaType" | "id">) =>
  `seerr:${title.mediaType ?? MediaType.TV}:${title.id}`;

export const fromSeerr = (
  title: SeerrCardTitle,
  options: {
    t: TFunction;
    api: Pick<SeerrApi, "imageProxy"> | undefined;
    /** A second line instead of the year: a request's status. */
    subtitle?: string;
  },
): CardModel => {
  const { t, api } = options;
  const isMovie = title.mediaType === MediaType.MOVIE;
  const media = isMovie ? "movie" : "show";
  const label = mediaLabel(t, media);
  const name =
    (isMovie ? (title as MovieResult).title : (title as TvResult).name) ?? "";
  const year = seerrYear(title);
  const poster = title.posterPath
    ? api?.imageProxy(title.posterPath, SEERR_POSTER_SIZE)
    : undefined;
  const wide = title.backdropPath
    ? api?.imageProxy(title.backdropPath, SEERR_WIDE_SIZE)
    : undefined;
  const subtitle =
    options.subtitle ?? ([label, year].filter(Boolean).join(" · ") || label);
  return {
    id: seerrKey(title),
    kind: isMovie ? "movie" : "series",
    mediaKind: media,
    mediaLabel: label,
    title: name,
    subtitle,
    poster: { uri: poster, aspect: aspect.poster, fit: "fill" },
    wide: { uri: wide ?? poster, aspect: aspect.landscape, fit: "fill" },
    badges: { newCount: 0, downloaded: false, finished: false },
    accessibilityLabel: spoken(name, subtitle),
  };
};
