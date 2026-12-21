import {
  type MediaInfo,
  type MediaRequest,
  MediaRequestStatus,
  MediaStatus,
} from "@/features/seerr/types";

export type RequestState =
  | "none"
  | "requested"
  | "approved"
  | "partial"
  | "available"
  | "declined"
  | "failed"
  | "blocked";

export type RequestTone = "neutral" | "waiting" | "positive" | "danger";

const TONES: Record<RequestState, RequestTone> = {
  none: "neutral",
  requested: "neutral",
  approved: "waiting",
  partial: "positive",
  available: "positive",
  declined: "danger",
  failed: "danger",
  blocked: "danger",
};

export const requestTone = (state: RequestState): RequestTone => TONES[state];

const fromMediaStatus = (
  status: MediaStatus | undefined,
): RequestState | undefined => {
  switch (status) {
    case MediaStatus.AVAILABLE:
      return "available";
    case MediaStatus.PARTIALLY_AVAILABLE:
      return "partial";
    case MediaStatus.PROCESSING:
      return "approved";
    case MediaStatus.PENDING:
      return "requested";
    case MediaStatus.BLOCKLISTED:
      return "blocked";
    default:
      return undefined;
  }
};

// The library's status comes first; with none (or deleted), the open
// requests decide.
export const titleRequestState = (
  media: MediaInfo | undefined,
): RequestState => {
  if (!media) return "none";
  const known =
    media.status === MediaStatus.DELETED
      ? undefined
      : fromMediaStatus(media.status);
  if (known) return known;
  const requests = media.requests ?? [];
  if (requests.some((r) => r.status === MediaRequestStatus.APPROVED)) {
    return "approved";
  }
  if (requests.some((r) => r.status === MediaRequestStatus.PENDING)) {
    return "requested";
  }
  return "none";
};

// A declined or failed request says so whatever the library holds.
export const requestRowState = (request: MediaRequest): RequestState => {
  if (request.status === MediaRequestStatus.DECLINED) return "declined";
  if (request.status === MediaRequestStatus.FAILED) return "failed";
  const status = request.is4k ? request.media?.status4k : request.media?.status;
  const fromMedia =
    status === MediaStatus.DELETED ? undefined : fromMediaStatus(status);
  if (fromMedia && fromMedia !== "blocked") {
    // Once approved it is under way even if the library has not caught up.
    if (
      fromMedia === "requested" &&
      request.status === MediaRequestStatus.APPROVED
    ) {
      return "approved";
    }
    return fromMedia;
  }
  switch (request.status) {
    case MediaRequestStatus.COMPLETED:
      return "available";
    case MediaRequestStatus.APPROVED:
      return "approved";
    default:
      return "requested";
  }
};

/** The user's own requests for the title still waiting for approval. */
export const cancellable = (
  media: MediaInfo | undefined,
  userId: number | undefined,
): MediaRequest[] =>
  userId === undefined
    ? []
    : (media?.requests ?? []).filter(
        (request) =>
          request.status === MediaRequestStatus.PENDING &&
          request.requestedBy?.id === userId,
      );

export type SheetAction = "request" | "requestMore" | "open" | "none";

export const sheetAction = ({
  state,
  canRequest,
  requestMore,
  inLibrary,
}: {
  state: RequestState;
  canRequest: boolean;
  requestMore: boolean;
  inLibrary: boolean;
}): SheetAction => {
  if (canRequest) return "request";
  if (requestMore) return "requestMore";
  if (inLibrary && (state === "available" || state === "partial")) {
    return "open";
  }
  return "none";
};
