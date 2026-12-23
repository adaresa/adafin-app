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

const hasRequest = (
  requests: MediaRequest[],
  status: keyof typeof MediaRequestStatus,
): boolean => requests.some((r) => r.status === MediaRequestStatus[status]);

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
  const requests = media.requests ?? [];
  // Seerr can leave a title waiting after its request was approved or failed.
  if (known === "requested" && !hasRequest(requests, "PENDING")) {
    if (hasRequest(requests, "APPROVED")) return "approved";
    if (hasRequest(requests, "FAILED")) return "failed";
  }
  if (known) return known;
  if (hasRequest(requests, "APPROVED")) return "approved";
  if (hasRequest(requests, "PENDING")) return "requested";
  return "none";
};

/**
 * The user's own requests for a title that can still be taken back: Seerr lets
 * its requester delete one only while it waits for approval. `only` narrows
 * them to the request the sheet was opened on.
 */
export const cancellableRequests = (
  media: MediaInfo | undefined,
  userId: number | undefined,
  only?: number,
): MediaRequest[] =>
  userId === undefined
    ? []
    : (media?.requests ?? []).filter(
        (request) =>
          request.status === MediaRequestStatus.PENDING &&
          request.requestedBy?.id === userId &&
          (only === undefined || request.id === only),
      );

/**
 * How the user's last request for a title ended, when it came to nothing and
 * the title can be asked for again. `only` is the request the sheet was opened on.
 */
export const endedRequestState = (
  media: MediaInfo | undefined,
  userId: number | undefined,
  only?: number,
): Extract<RequestState, "declined" | "failed"> | undefined => {
  if (userId === undefined || titleRequestState(media) !== "none") return;
  const last = (media?.requests ?? [])
    .filter(
      (request) =>
        request.requestedBy?.id === userId &&
        (only === undefined || request.id === only),
    )
    .sort((a, b) => b.id - a.id)[0];
  if (last?.status === MediaRequestStatus.DECLINED) return "declined";
  if (last?.status === MediaRequestStatus.FAILED) return "failed";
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

/** What is here already has no download to follow: a better copy comes unasked. */
export const followsDownload = (state: RequestState): boolean =>
  state === "requested" || state === "approved" || state === "partial";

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
