import type { Api } from "@jellyfin/sdk";
import {
  AWAITED_TITLE_EVENT,
  LONGEST_AWAITED_TITLE,
} from "@/constants/Notifications";
import {
  MediaRequestStatus,
  MediaStatus,
  MediaType,
  type MovieDetails,
  type TvDetails,
} from "@/features/seerr/types";
import { notificationPaths } from "@/utils/notificationPaths";
import type { MyEvent } from "@/utils/notificationPreferences";

export type AwaitedMediaType = "movie" | "tv";

export type AwaitedTitle = {
  mediaType: AwaitedMediaType;
  tmdbId: number;
  tvdbId?: number | null;
  title: string;
  year?: number | null;
  addedAt: string;
  /** It arrived during a pause, and is told once the pause is over. */
  arrived: boolean;
};

export type AwaitTitleRequest = {
  mediaType: AwaitedMediaType;
  tmdbId: number;
  tvdbId?: number;
  title: string;
  year?: number;
};

const awaitedPath = (api: Api): string =>
  `${notificationPaths(api.basePath).mine}/awaited`;

export const getAwaitedTitles = async (api: Api): Promise<AwaitedTitle[]> =>
  (await api.pluginGet<AwaitedTitle[]>(awaitedPath(api))).data;

export const awaitTitle = async (
  api: Api,
  request: AwaitTitleRequest,
): Promise<AwaitedTitle[]> =>
  (await api.pluginPost<AwaitedTitle[]>(awaitedPath(api), request)).data;

export const stopAwaitingTitle = async (
  api: Api,
  mediaType: AwaitedMediaType,
  tmdbId: number,
): Promise<AwaitedTitle[]> =>
  (
    await api.pluginDelete<AwaitedTitle[]>(
      `${awaitedPath(api)}/${mediaType}/${tmdbId}`,
    )
  ).data;

const same =
  (mediaType: AwaitedMediaType, tmdbId: number) => (title: AwaitedTitle) =>
    title.mediaType === mediaType && title.tmdbId === tmdbId;

export const isAwaited = (
  list: AwaitedTitle[] | undefined,
  mediaType: AwaitedMediaType,
  tmdbId: number,
): boolean => !!list?.some(same(mediaType, tmdbId));

/** The list with a title added, first, as the plugin answers it. */
export const withAwaited = (
  list: AwaitedTitle[],
  request: AwaitTitleRequest,
  addedAt: string,
): AwaitedTitle[] =>
  isAwaited(list, request.mediaType, request.tmdbId)
    ? list
    : [{ ...request, addedAt, arrived: false }, ...list];

export const withoutAwaited = (
  list: AwaitedTitle[],
  mediaType: AwaitedMediaType,
  tmdbId: number,
): AwaitedTitle[] => list.filter((title) => !same(mediaType, tmdbId)(title));

const yearOf = (date: string | undefined): number | undefined => {
  const year = Number.parseInt(date?.slice(0, 4) ?? "", 10);
  return Number.isNaN(year) ? undefined : year;
};

/** A show carries its TVDB id when Seerr has it: many shows in Jellyfin only have that one. */
export const awaitRequestFrom = (
  details: MovieDetails | TvDetails | undefined,
  mediaType: MediaType,
): AwaitTitleRequest | undefined => {
  if (!details?.id) return undefined;
  const movie = mediaType === MediaType.MOVIE;
  // The plugin refuses a blank or longer title.
  const title = (
    movie ? (details as MovieDetails).title : (details as TvDetails).name
  )
    ?.trim()
    .slice(0, LONGEST_AWAITED_TITLE);
  if (!title) return undefined;

  const year = yearOf(
    movie
      ? (details as MovieDetails).releaseDate
      : (details as TvDetails).firstAirDate,
  );
  const tvdbId = movie ? undefined : details.externalIds?.tvdbId;
  return {
    mediaType: movie ? "movie" : "tv",
    tmdbId: details.id,
    ...(tvdbId && tvdbId > 0 ? { tvdbId } : {}),
    title,
    ...(year ? { year } : {}),
  };
};

const ON_THE_SERVER: ReadonlySet<MediaStatus> = new Set([
  MediaStatus.AVAILABLE,
  MediaStatus.PARTIALLY_AVAILABLE,
]);

/** Not for a title the person requested themselves: Seerr already tells them about it. */
export const showsAwaitButton = ({
  details,
  seerrUserId,
  events,
}: {
  details: MovieDetails | TvDetails | undefined;
  seerrUserId: number | undefined;
  events: MyEvent[] | undefined;
}): boolean => {
  if (!details) return false;
  const event = events?.find((e) => e.key === AWAITED_TITLE_EVENT);
  if (!event?.enabled) return false;

  const media = details.mediaInfo;
  if (media?.jellyfinMediaId) return false;
  if (media?.status !== undefined && ON_THE_SERVER.has(media.status)) {
    return false;
  }
  return !media?.requests?.some(
    (request) =>
      seerrUserId !== undefined &&
      request.requestedBy?.id === seerrUserId &&
      // Seerr never tells about a declined request, and a 4K one only about the 4K copy.
      request.status !== MediaRequestStatus.DECLINED &&
      !request.is4k,
  );
};
