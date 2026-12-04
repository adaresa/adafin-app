/**
 * How one queued read reaches the server, answered with the status the queue
 * reads (`classifyProgressResult`).
 */
import {
  ManhwaHttpError,
  ManhwaUnavailableError,
} from "@/features/manhwa/session/transport";
import type { ProgressEntry, ProgressSendResult } from "./progressQueue";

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
 * The chapter's own Jellyfin user data, as Jellyfin's web reader keeps it.
 * Jellyfin keeps whatever it is sent, so the newer read wins here: a read
 * older than the server's `LastPlayedDate` is not sent and counts as a 409.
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
