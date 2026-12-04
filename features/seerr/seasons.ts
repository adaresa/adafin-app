import { MediaRequestStatus, MediaStatus, type TvDetails } from "./types";

const BADGE_STATUS: Record<SeasonBadge, MediaStatus> = {
  not_requested: MediaStatus.UNKNOWN,
  pending: MediaStatus.PENDING,
  requested: MediaStatus.PROCESSING,
  partially_available: MediaStatus.PARTIALLY_AVAILABLE,
  available: MediaStatus.AVAILABLE,
};

// Read through seasonRows: a request's `MediaRequestStatus` is numbered
// differently from the library's `MediaStatus`, so it cannot be read as one.
export const seasonsWithStatus = (details: TvDetails) => {
  const rows = new Map(
    seasonRows(details, { specials: true }).map((row) => [
      row.seasonNumber,
      row,
    ]),
  );

  return details.seasons.map((season) => {
    const row = rows.get(season.seasonNumber);
    return {
      ...season,
      status: row ? seasonRowStatus(row) : MediaStatus.UNKNOWN,
    };
  });
};

export const seasonRowStatus = (row: SeasonRow): MediaStatus =>
  row.badge
    ? BADGE_STATUS[row.badge]
    : // No badge, as for a failed request: it stands, so not asked again.
      row.locked
      ? MediaStatus.PENDING
      : MediaStatus.UNKNOWN;

// Season selection as Seerr's own TvRequestModal has it.

export interface SeasonQuota {
  limit?: number;
  remaining?: number;
}

// A season the library has lost can be asked for again.
const IN_LIBRARY = new Set([
  MediaStatus.AVAILABLE,
  MediaStatus.PARTIALLY_AVAILABLE,
  MediaStatus.PROCESSING,
]);

const standingRequests = (details: TvDetails) =>
  (details.mediaInfo?.requests ?? []).filter(
    (request) =>
      !request.is4k &&
      request.status !== MediaRequestStatus.DECLINED &&
      request.status !== MediaRequestStatus.COMPLETED,
  );

const requestedSeasons = (details: TvDetails): Set<number> => {
  const asked = standingRequests(details).flatMap((request) =>
    (request.seasons ?? []).map((season) => season.seasonNumber),
  );
  const inLibrary = (details.mediaInfo?.seasons ?? [])
    .filter((season) => IN_LIBRARY.has(season.status))
    .map((season) => season.seasonNumber);

  return new Set([...asked, ...inLibrary]);
};

export const unrequestedSeasons = (
  details: TvDetails,
  { specials = false }: { specials?: boolean } = {},
): number[] => {
  const requested = requestedSeasons(details);

  return details.seasons
    .filter(
      (season) =>
        season.episodeCount !== 0 &&
        (specials || season.seasonNumber > 0) &&
        !requested.has(season.seasonNumber),
    )
    .map((season) => season.seasonNumber);
};

export const roomForOneMore = (
  selected: number[],
  quota?: SeasonQuota,
): boolean => !quota?.limit || (quota.remaining ?? 0) - selected.length > 0;

// The quota can change under a selection (Request as, a request elsewhere);
// Seerr then refuses the whole request.
export const withinQuota = (selected: number[], quota?: SeasonQuota): boolean =>
  !quota?.limit || selected.length <= (quota.remaining ?? 0);

export const roomForAll = (
  unrequested: number[],
  quota?: SeasonQuota,
): boolean => !quota?.limit || (quota.remaining ?? 0) >= unrequested.length;

export const toggleSeason = (
  selected: number[],
  seasonNumber: number,
  unrequested: number[],
  quota?: SeasonQuota,
): number[] => {
  if (!unrequested.includes(seasonNumber)) return selected;
  if (selected.includes(seasonNumber)) {
    return selected.filter((number) => number !== seasonNumber);
  }
  if (!roomForOneMore(selected, quota)) return selected;
  return [...selected, seasonNumber];
};

// The specials count: the label says what toggleAllSeasons does, not what
// Seerr's own switch shows.
export const selectsAll = (
  selected: number[],
  unrequested: number[],
): boolean => unrequested.some((season) => !selected.includes(season));

export const toggleAllSeasons = (
  selected: number[],
  unrequested: number[],
  quota?: SeasonQuota,
): number[] => {
  if (!selectsAll(selected, unrequested)) return [];
  return roomForAll(unrequested, quota) ? unrequested : selected;
};

export type SeasonBadge =
  | "not_requested"
  | "pending"
  | "requested"
  | "partially_available"
  | "available";

export interface SeasonRow {
  seasonNumber: number;
  episodeCount: number;
  // None where Seerr draws none, such as a failed request.
  badge?: SeasonBadge;
  locked: boolean;
}

export const seasonRows = (
  details: TvDetails,
  { specials = false }: { specials?: boolean } = {},
): SeasonRow[] => {
  const standing = standingRequests(details);

  return details.seasons
    .filter(
      (season) =>
        season.episodeCount !== 0 && (specials || season.seasonNumber !== 0),
    )
    .map((season) => {
      const seasonRequest = standing
        .flatMap((request) => request.seasons ?? [])
        .find(
          (asked) =>
            asked.seasonNumber === season.seasonNumber &&
            asked.status !== MediaRequestStatus.COMPLETED,
        );
      const mediaSeason = details.mediaInfo?.seasons?.find(
        (known) =>
          known.seasonNumber === season.seasonNumber &&
          known.status !== MediaStatus.UNKNOWN &&
          known.status !== MediaStatus.DELETED,
      );

      let badge: SeasonBadge | undefined;
      if (mediaSeason?.status === MediaStatus.AVAILABLE) badge = "available";
      else if (mediaSeason?.status === MediaStatus.PARTIALLY_AVAILABLE)
        badge = "partially_available";
      else if (
        mediaSeason?.status === MediaStatus.PROCESSING ||
        (!mediaSeason && seasonRequest?.status === MediaRequestStatus.APPROVED)
      )
        badge = "requested";
      else if (
        !mediaSeason &&
        seasonRequest?.status === MediaRequestStatus.PENDING
      )
        badge = "pending";
      else if (!mediaSeason && !seasonRequest) badge = "not_requested";

      return {
        seasonNumber: season.seasonNumber,
        episodeCount: season.episodeCount,
        badge,
        locked: !!mediaSeason || !!seasonRequest,
      };
    });
};
