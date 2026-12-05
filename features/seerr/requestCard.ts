import {
  type DownloadingItem,
  type MediaRequest,
  MediaRequestStatus,
  MediaStatus,
  MediaType,
} from "./types";

// Seerr's RequestCard badge and downloads, as data.

export type RequestBadgeTone = "success" | "primary" | "warning" | "danger";

export type RequestBadgeLabel =
  | "available"
  | "partially_available"
  | "requested"
  | "processing"
  | "pending"
  | "declined"
  | "failed"
  | "blocklisted"
  | "deleted";

export interface RequestBadge {
  tone: RequestBadgeTone;
  label: RequestBadgeLabel;
  progress?: number;
}

export const downloadProgress = (item: DownloadingItem): number =>
  item.size ? Math.round(((item.size - item.sizeLeft) / item.size) * 100) : 0;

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

export const requestBadge = (
  request: MediaRequest,
): RequestBadge | undefined => {
  const status = request.is4k ? request.media?.status4k : request.media?.status;

  if (request.status === MediaRequestStatus.DECLINED) {
    return { tone: "danger", label: "declined" };
  }
  if (request.status === MediaRequestStatus.FAILED) {
    return { tone: "danger", label: "failed" };
  }
  if (
    request.status === MediaRequestStatus.PENDING &&
    status === MediaStatus.DELETED
  ) {
    return { tone: "warning", label: "pending" };
  }

  const [download] = requestDownloads(request);
  // A download under way reads "Processing", whatever the library says.
  const underWay = (
    tone: RequestBadgeTone,
    label: RequestBadgeLabel,
  ): RequestBadge =>
    download
      ? { tone, label: "processing", progress: downloadProgress(download) }
      : { tone, label };

  switch (status) {
    case MediaStatus.AVAILABLE:
      return underWay("success", "available");
    case MediaStatus.PARTIALLY_AVAILABLE:
      return underWay("success", "partially_available");
    case MediaStatus.PROCESSING:
      return underWay("primary", "requested");
    case MediaStatus.PENDING:
      return { tone: "warning", label: "pending" };
    case MediaStatus.BLOCKLISTED:
      return { tone: "danger", label: "blocklisted" };
    case MediaStatus.DELETED:
      return underWay("danger", "deleted");
    default:
      return undefined;
  }
};

// A Jellyfin user's avatar is a server path served without a session.
export const seerrAvatarUrl = (
  baseUrl: string,
  avatar: string | null | undefined,
): string | undefined => {
  if (!avatar) return undefined;
  return /^https?:\/\//i.test(avatar) ? avatar : `${baseUrl}${avatar}`;
};

// Which sides of a scrolling row hide more, for its fades.
export const overflowEdges = ({
  offset,
  width,
  contentWidth,
}: {
  offset: number;
  width: number;
  contentWidth: number;
}): { start: boolean; end: boolean } => {
  "worklet";
  return {
    start: offset > 1,
    end: offset + width < contentWidth - 1,
  };
};

export const slideLimit = ({
  width,
  contentWidth,
}: {
  width: number;
  contentWidth: number;
}): number => {
  "worklet";
  return Math.min(0, width - contentWidth);
};
