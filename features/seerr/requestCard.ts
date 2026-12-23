import {
  type DownloadingItem,
  type MediaInfo,
  type MediaRequest,
  MediaType,
} from "./types";

export const downloadProgress = (item: DownloadingItem): number =>
  item.size ? Math.round(((item.size - item.sizeLeft) / item.size) * 100) : 0;

/** Every download of a title, 4K included. */
export const titleDownloads = (
  media: Pick<MediaInfo, "downloadStatus" | "downloadStatus4k"> | undefined,
): DownloadingItem[] => [
  ...(media?.downloadStatus ?? []),
  ...(media?.downloadStatus4k ?? []),
];

// For a series, only the seasons it asked for.
export const requestDownloads = (request: MediaRequest): DownloadingItem[] => {
  const items =
    (request.is4k
      ? request.media?.downloadStatus4k
      : request.media?.downloadStatus) ?? [];
  const seasons =
    request.type === MediaType.TV
      ? (request.seasons ?? []).map((season) => season.seasonNumber)
      : [];
  if (seasons.length === 0) return items;
  return items.filter(
    (item) => item.episode && seasons.includes(item.episode.seasonNumber),
  );
};

export interface DownloadSummary {
  /** Whole percent, 100 only once every byte is here. */
  percent: number;
  /** Until the last of them is down; missing while one can't say. */
  minutesLeft?: number;
  /** The one episode on its way, when it is only one. */
  episode?: { season: number; episode: number };
}

const TIME_LEFT = /^(?:(\d+)\.)?(\d+):(\d{2}):(\d{2})/;

/** Radarr's and Sonarr's "00:20:13", with days as "1.02:03:04", in minutes. */
export const parseTimeLeft = (
  timeLeft: string | null | undefined,
): number | undefined => {
  const match = TIME_LEFT.exec(timeLeft ?? "");
  if (!match) return undefined;
  const [days, hours, minutes, seconds] = match
    .slice(1)
    .map((part) => Number(part ?? 0));
  const total = days * 1440 + hours * 60 + minutes + seconds / 60;
  return total > 0 ? total : undefined;
};

/** Several downloads as one: how much of them is here, and when the last is done. */
export const summarizeDownloads = (
  items: readonly DownloadingItem[],
): DownloadSummary | undefined => {
  if (items.length === 0) return undefined;
  // A season in one download is listed once per episode, each with its size.
  const downloads = [
    ...new Map(
      items.map((item, index) => [item.downloadId || `#${index}`, item]),
    ).values(),
  ];
  const size = downloads.reduce((sum, item) => sum + (item.size || 0), 0);
  const left = downloads.reduce((sum, item) => sum + (item.sizeLeft || 0), 0);
  const share = size > 0 ? (size - left) / size : 0;
  const percent = Math.min(100, Math.max(0, Math.floor(share * 100)));
  const times = downloads
    .filter((item) => item.sizeLeft > 0)
    .map((item) => parseTimeLeft(item.timeLeft));
  const known = times.filter((time) => time !== undefined);
  const episodes = new Map(
    items.flatMap(({ episode }) =>
      episode
        ? [[`${episode.seasonNumber}:${episode.episodeNumber}`, episode]]
        : [],
    ),
  );
  const [only] = episodes.values();
  return {
    percent,
    minutesLeft:
      known.length > 0 && known.length === times.length
        ? Math.max(...known)
        : undefined,
    episode:
      episodes.size === 1 && only
        ? { season: only.seasonNumber, episode: only.episodeNumber }
        : undefined,
  };
};

/** An estimate, so in steps that grow with it: 7, 20, 80 minutes, 5 hours. */
export const roundMinutesLeft = (minutes: number): number => {
  const step = minutes <= 10 ? 1 : minutes < 60 ? 5 : minutes < 180 ? 10 : 60;
  return Math.max(1, Math.round(minutes / step) * step);
};
