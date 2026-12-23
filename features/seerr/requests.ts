import { mediaTypeOf } from "./media";
import { hasPermission, Permission } from "./permissions";
import { unrequestedSeasons } from "./seasons";
import {
  MediaRequestStatus,
  MediaStatus,
  MediaType,
  type MovieDetails,
  type MovieResult,
  type PersonCreditCast,
  type ServarrTag,
  type TvDetails,
  type TvResult,
} from "./types";

const SETTLED = new Set([
  MediaStatus.AVAILABLE,
  MediaStatus.BLOCKLISTED,
  MediaStatus.PENDING,
  MediaStatus.PROCESSING,
]);

// The kind of title comes from the title, not `mediaInfo`, which a title
// Seerr has never seen lacks.
export const canRequest = (
  item:
    | MovieResult
    | TvResult
    | MovieDetails
    | TvDetails
    | PersonCreditCast
    | undefined,
  permissions: number,
): boolean => {
  if (!item) return false;

  const media = item.mediaInfo;
  const asked = media?.requests?.some(
    (r) =>
      r.status === MediaRequestStatus.PENDING ||
      r.status === MediaRequestStatus.APPROVED,
  );
  if (asked || (media?.status !== undefined && SETTLED.has(media.status))) {
    return false;
  }

  return hasPermission(
    [
      Permission.REQUEST,
      mediaTypeOf(item) === MediaType.MOVIE
        ? Permission.REQUEST_MOVIE
        : Permission.REQUEST_TV,
    ],
    permissions,
    { type: "or" },
  );
};

// Seerr refuses a request naming any user, the caller included, without both.
export const canRequestForOthers = (permissions: number): boolean =>
  hasPermission(
    [Permission.MANAGE_USERS, Permission.MANAGE_REQUESTS],
    permissions,
  );

/** Films, shows or both: whether this account can ask for anything at all. */
export const canRequestAny = (permissions: number): boolean =>
  hasPermission(
    [Permission.REQUEST, Permission.REQUEST_MOVIE, Permission.REQUEST_TV],
    permissions,
    { type: "or" },
  );

export const canRequestTv = (permissions: number): boolean =>
  hasPermission([Permission.REQUEST, Permission.REQUEST_TV], permissions, {
    type: "or",
  });

// Seerr's "Request more": a known series with a season left. Unknown, or
// deleted with nothing pending, it offers plain Request instead.
export const canRequestMore = (
  series: TvDetails | undefined,
  permissions: number,
  { specials = false }: { specials?: boolean } = {},
): boolean => {
  const media = series?.mediaInfo;
  if (!series || !media || media.status === MediaStatus.UNKNOWN) return false;
  if (media.status === MediaStatus.BLOCKLISTED) return false;
  if (
    media.status === MediaStatus.DELETED &&
    !media.requests?.some((r) => r.status === MediaRequestStatus.PENDING)
  ) {
    return false;
  }
  if (!canRequestTv(permissions)) {
    return false;
  }
  return unrequestedSeasons(series, { specials }).length > 0;
};

export const requestOffer = (
  title:
    | MovieResult
    | TvResult
    | MovieDetails
    | TvDetails
    | PersonCreditCast
    | undefined,
  mediaType: MediaType | undefined,
  permissions: number,
  { specials = false }: { specials?: boolean } = {},
): { canRequest: boolean; requestMore: boolean; offersRequest: boolean } => {
  const asNew = canRequest(title, permissions);
  const more =
    mediaType === MediaType.TV &&
    canRequestMore(title as TvDetails, permissions, { specials });
  return { canRequest: asNew, requestMore: more, offersRequest: asNew || more };
};

// The server's defaults until one is toggled, then the picked ones.
export const requestTagIds = (
  picked: number[] | undefined,
  defaults: ServarrTag[],
): number[] => picked ?? defaults.map((tag) => tag.id);

export const requestTagsLabel = (
  tags: ServarrTag[],
  ids: number[],
): string | undefined =>
  tags
    .filter((tag) => ids.includes(tag.id))
    .map((tag) => tag.label)
    .join(", ") || undefined;
