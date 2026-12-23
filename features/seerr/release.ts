import type { TFunction } from "i18next";
import { COMING_UP_DAYS, WEEKDAY_DAYS } from "@/constants/ComingUp";
import type {
  MediaInfo,
  MediaRequest,
  MovieDetails,
  TvDetails,
} from "@/features/seerr/types";
import {
  MediaRequestStatus,
  MediaStatus,
  MediaType,
} from "@/features/seerr/types";
import { unbroken } from "@/utils/media/format";
import { airDayOffset, localDayKey } from "@/utils/upcomingEpisodes";

/** When something asked for comes out next. `day` is "2026-01-14". */
export type Release =
  | { kind: "movie"; day: string }
  | { kind: "episode"; day: string; season: number; episode: number };

const DIGITAL_RELEASE = 4;
const DAY = /^\d{4}-\d{2}-\d{2}/;

// TMDB's dates are days, some with midnight UTC behind them: read as days, or
// they fall on the day before west of UTC.
const dayOf = (date: string | null | undefined): string | undefined =>
  date?.match(DAY)?.[0];

/**
 * When a film can be watched at home: the region's own date, else the first
 * anywhere. None once it is out somewhere, as copies are there from then on.
 */
const movieRelease = (
  details: MovieDetails,
  region: string,
  now: Date,
): Release | undefined => {
  const dates = (details.releases?.results ?? []).flatMap((country) =>
    (country.release_dates ?? [])
      .filter((release) => release.type === DIGITAL_RELEASE)
      .flatMap((release) => {
        const day = dayOf(release.release_date);
        return day ? [{ day, own: country.iso_3166_1 === region }] : [];
      }),
  );
  if (dates.length === 0) return undefined;
  if (dates.some(({ day }) => airDayOffset(day, now) < 0)) return undefined;
  const own = dates.filter((date) => date.own);
  const [day] = (own.length > 0 ? own : dates).map((date) => date.day).sort();
  return { kind: "movie", day };
};

/** Only an episode of a season asked for: the server fetches no other. */
const episodeRelease = (
  details: TvDetails,
  seasons: readonly number[],
  now: Date,
): Release | undefined => {
  const next = details.nextEpisodeToAir;
  const day = dayOf(next?.airDate);
  const season = next?.seasonNumber;
  const episode = next?.episodeNumber;
  if (!day || season === undefined || episode === undefined) return undefined;
  if (!seasons.includes(season) || airDayOffset(day, now) < 0) return undefined;
  return { kind: "episode", day, season, episode };
};

export const nextRelease = (
  details: MovieDetails | TvDetails | undefined,
  mediaType: MediaType,
  {
    region,
    seasons,
    now = new Date(),
  }: { region: string; seasons: readonly number[]; now?: Date },
): Release | undefined => {
  if (!details) return undefined;
  return mediaType === MediaType.TV
    ? episodeRelease(details as TvDetails, seasons, now)
    : movieRelease(details as MovieDetails, region, now);
};

const ENDED: readonly MediaRequestStatus[] = [
  MediaRequestStatus.DECLINED,
  MediaRequestStatus.FAILED,
];

/** A declined or failed request brings nothing, whatever the date. */
export const isLiveRequest = (request: MediaRequest): boolean =>
  !ENDED.includes(request.status);

/** The seasons a title's live requests ask for between them. */
export const requestedSeasons = (
  requests: readonly MediaRequest[] | undefined,
): number[] => [
  ...new Set(
    (requests ?? [])
      .filter(isLiveRequest)
      .flatMap((request) => request.seasons ?? [])
      .map((season) => season.seasonNumber),
  ),
];

/**
 * Whether the server has nothing to fetch before this date: a season's start
 * says nothing about an earlier season still on its way.
 */
export const waitsForRelease = (
  release: Release | undefined,
  media: Pick<MediaInfo, "requests" | "seasons"> | undefined,
): boolean => {
  if (!release) return false;
  if (release.kind === "movie") return true;
  if (release.episode !== 1) return false;
  return requestedSeasons(media?.requests).every(
    (season) =>
      season >= release.season ||
      media?.seasons?.find((row) => row.seasonNumber === season)?.status ===
        MediaStatus.AVAILABLE,
  );
};

/** "Friday" within the week, then "Jan 14", with the year once it isn't this one's. */
const dayLabel = (day: string, now: Date, locale?: string): string => {
  const near = airDayOffset(day, now) < WEEKDAY_DAYS;
  const sameYear = day.slice(0, 4) === localDayKey(now).slice(0, 4);
  return new Date(day).toLocaleDateString(locale, {
    ...(near
      ? { weekday: "long" }
      : {
          month: "short",
          day: "numeric",
          ...(sameYear || airDayOffset(day, now) <= COMING_UP_DAYS
            ? {}
            : { year: "numeric" }),
        }),
    timeZone: "UTC",
  });
};

/** "New episode Friday", "Season 2 starts tomorrow", "Out Jan 14". */
export const releaseLabel = (
  t: TFunction,
  release: Release,
  { now = new Date(), locale }: { now?: Date; locale?: string } = {},
): string => {
  const offset = airDayOffset(release.day, now);
  const when = offset <= 0 ? "today" : offset === 1 ? "tomorrow" : "on";
  const what =
    release.kind === "movie"
      ? "movie"
      : release.episode === 1
        ? "season"
        : "episode";
  return t(`adafin.coming_up.${what}_${when}`, {
    day: unbroken(dayLabel(release.day, now, locale)),
    ...(release.kind === "episode" ? { season: release.season } : {}),
  });
};

/** "Out Jan 14 · your server fetches it then". */
export const releaseLine = (
  t: TFunction,
  release: Release,
  { now = new Date(), locale }: { now?: Date; locale?: string } = {},
): string => {
  const label = releaseLabel(t, release, { now, locale });
  return airDayOffset(release.day, now) <= 0
    ? t("adafin.coming_up.fetched_today", { release: label })
    : t("adafin.coming_up.fetched_then", { release: label });
};
