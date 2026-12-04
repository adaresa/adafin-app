/**
 * How one queued read reaches the server, per manhwa API. Both answer with
 * the status the queue reads (`classifyProgressResult`), so the queue itself
 * does not know which API it sends to.
 */
import { ADAFIN_CLIENT_NAME } from "@/constants/Identity";
import {
  ManhwaHttpError,
  ManhwaUnavailableError,
} from "@/features/manhwa/session/transport";
import {
  type ProgressEntry,
  type ProgressSendResult,
  progressionBody,
  progressionUrl,
} from "./progressQueue";

export type Request = (url: string, init: RequestInit) => Promise<Response>;

const failure = (error: unknown): ProgressSendResult => {
  if (error instanceof ManhwaUnavailableError) {
    return { kind: "unavailable", retryAfterMs: error.retryAfterMs };
  }
  if (error instanceof ManhwaHttpError) {
    return { kind: "status", status: error.status };
  }
  // No ready session (ManhwaAccessError) or a cancelled request.
  return { kind: "no_session" };
};

/**
 * Api 1: `PUT <komga>/books/{id}/progression`, through the bridge session.
 * The server keeps it only when `modified` is after its stored read (409).
 */
export const progressSender =
  (request: Request, komgaUrl: string, deviceId: string) =>
  async (entry: ProgressEntry): Promise<ProgressSendResult> => {
    try {
      const response = await request(progressionUrl(komgaUrl, entry.bookId), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          progressionBody(entry, { id: deviceId, name: ADAFIN_CLIENT_NAME }),
        ),
      });
      return { kind: "status", status: response.status };
    } catch (error) {
      return failure(error);
    }
  };

/** Jellyfin's ticks per page: `PlaybackPositionTicks = page × 10000`. */
export const TICKS_PER_PAGE = 10_000;

/**
 * Jellyfin writes times with seven fractional digits and sometimes without a
 * zone; both read as UTC milliseconds here. NaN when unreadable.
 */
export const jellyfinTime = (value: unknown): number => {
  if (typeof value !== "string" || !value) return Number.NaN;
  const trimmed = value.replace(/(\.\d{3})\d+/, "$1");
  const zoned = /(Z|[+-]\d{2}:?\d{2})$/.test(trimmed) ? trimmed : `${trimmed}Z`;
  return Date.parse(zoned);
};

/**
 * The body of `POST /UserItems/{id}/UserData` for a read: the 0-based page
 * in ticks and the read's own time; a finished chapter is `Played` at 0.
 * `Played` is left out otherwise, so re-reading a finished chapter keeps it
 * finished.
 */
export const userDataBody = (entry: ProgressEntry) =>
  entry.position >= entry.pagesCount
    ? {
        Played: true,
        PlaybackPositionTicks: 0,
        LastPlayedDate: entry.modified,
      }
    : {
        PlaybackPositionTicks:
          Math.max(0, Math.floor(entry.position) - 1) * TICKS_PER_PAGE,
        LastPlayedDate: entry.modified,
      };

/**
 * Api 2: the chapter's own Jellyfin user data, as Jellyfin's web reader
 * keeps it. Jellyfin keeps whatever it is sent, so the newer-read rule of
 * api 1 is kept here: a read older than the server's `LastPlayedDate` is not
 * sent and counts as a 409.
 */
export const userDataProgressSender =
  (request: Request, jellyfinUrl: string) =>
  async (entry: ProgressEntry): Promise<ProgressSendResult> => {
    const url = `${jellyfinUrl}/UserItems/${encodeURIComponent(entry.bookId)}/UserData`;
    try {
      const current = await request(url, {
        method: "GET",
        headers: { Accept: "application/json" },
      });
      if (!current.ok) return { kind: "status", status: current.status };
      const data = (await current.json().catch(() => ({}))) as {
        LastPlayedDate?: unknown;
      };
      const stored = jellyfinTime(data?.LastPlayedDate);
      if (stored > Date.parse(entry.modified)) {
        return { kind: "status", status: 409 };
      }
      const response = await request(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(userDataBody(entry)),
      });
      return { kind: "status", status: response.status };
    } catch (error) {
      return failure(error);
    }
  };
