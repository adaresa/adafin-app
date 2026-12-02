/**
 * Where a Seerr title or request stands, in Adafin's words (design brief §2,
 * mockup "Search & Add"): one small set of states, each with a tone from
 * Tide's palette (§5.1: positive, waiting, neutral, danger) instead of
 * Seerr's own chip colours. Pure; the screens map a state to its label.
 */
import {
  type MediaInfo,
  type MediaRequest,
  MediaRequestStatus,
  MediaStatus,
} from "@/features/seerr/types";

export type RequestState =
  /** Nothing asked for yet: Request. */
  | "none"
  /** Asked for, waiting for an admin's approval. */
  | "requested"
  /** Approved; the server is fetching it. */
  | "approved"
  /** Some seasons are in the library. */
  | "partial"
  /** In the library. */
  | "available"
  | "declined"
  | "failed"
  /** The server's admin keeps it out. */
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

/**
 * A title's state from what Seerr knows of it (`mediaInfo` on a search or
 * discover result, or on its details). The library's status comes first; a
 * title Seerr holds no status for, or one deleted from the library, falls
 * back to its open requests. A deleted title with nothing pending can be
 * asked for again.
 */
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

/**
 * One of the user's requests, for Your requests: a declined or failed
 * request says so whatever the library holds; otherwise the library's status
 * of the title tells how far it got, and the request's own status when the
 * library has none.
 */
export const requestRowState = (request: MediaRequest): RequestState => {
  if (request.status === MediaRequestStatus.DECLINED) return "declined";
  if (request.status === MediaRequestStatus.FAILED) return "failed";
  const status = request.is4k ? request.media?.status4k : request.media?.status;
  const fromMedia =
    status === MediaStatus.DELETED ? undefined : fromMediaStatus(status);
  if (fromMedia && fromMedia !== "blocked") {
    // The library's "pending" is the request's own; once approved it is
    // under way even if the library has not caught up.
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

/** What the request sheet's main button does for a title in `state`. */
export type SheetAction =
  /** Send a request (a show picks its seasons first). */
  | "request"
  /** A show with seasons left to ask for. */
  | "requestMore"
  /** Open it in the library. */
  | "open"
  /** Nothing to do: the state says why. */
  | "none";

export const sheetAction = ({
  state,
  canRequest,
  requestMore,
  inLibrary,
}: {
  state: RequestState;
  /** Seerr's rule: the user may ask for it and nobody has yet. */
  canRequest: boolean;
  /** Seerr's rule: a known show with seasons left. */
  requestMore: boolean;
  /** The library has it under a Jellyfin id the app can open. */
  inLibrary: boolean;
}): SheetAction => {
  if (canRequest) return "request";
  if (requestMore) return "requestMore";
  if (inLibrary && (state === "available" || state === "partial")) {
    return "open";
  }
  return "none";
};
