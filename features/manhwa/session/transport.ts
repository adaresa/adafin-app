/**
 * What every manhwa request goes through (`JellyfinManhwaSession`, with
 * Jellyfin's own sign-in). Screens, the reader, progress and downloads only
 * see this.
 */
import {
  MANHWA_REQUEST_TIMEOUT_MS,
  MANHWA_RETRY_MAX_MS,
} from "@/constants/Manhwa";
import { perfRequest } from "@/utils/perf/trace";
import type { Limiter } from "./limiter";

export type ManhwaAccess =
  | { state: "connecting" }
  /** Signed in and linked to a reading account. */
  | { state: "ready" }
  /** Signed in, but this profile has no reading account yet. */
  | { state: "unlinked" }
  /** The server owner has not enabled manhwa for this profile. */
  | { state: "not_enabled" }
  /** Refused for another reason; Jellyfin's own 401 handling decides. */
  | { state: "denied"; reason: string }
  /** The server or the network is not answering; worth retrying. */
  | { state: "unavailable" };

/** A request that cannot run in the current access state. */
export class ManhwaAccessError extends Error {
  constructor(readonly access: ManhwaAccess) {
    super(`Manhwa access: ${access.state}`);
    this.name = "ManhwaAccessError";
  }
}

/** Temporarily unavailable: 502, 503, 504 or no answer. Retry later. */
export class ManhwaUnavailableError extends Error {
  constructor(
    readonly status: number | undefined,
    readonly retryAfterMs: number | undefined,
  ) {
    super(
      status ? `Reading service answered ${status}` : "Reading service offline",
    );
    this.name = "ManhwaUnavailableError";
  }
}

/** Any other answer the caller did not expect. */
export class ManhwaHttpError extends Error {
  constructor(readonly status: number) {
    super(`Reading service answered ${status}`);
    this.name = "ManhwaHttpError";
  }
}

export const UNAVAILABLE_STATUSES = new Set([502, 503, 504]);

/**
 * Milliseconds from a Retry-After value, either delta-seconds or an HTTP date,
 * capped at MANHWA_RETRY_MAX_MS. Undefined when absent or unreadable.
 */
export const parseRetryAfter = (
  value: string | null | undefined,
  now: number = Date.now(),
): number | undefined => {
  if (!value) return undefined;
  const trimmed = value.trim();
  let ms: number;
  if (/^\d+$/.test(trimmed)) {
    ms = Number(trimmed) * 1000;
  } else {
    const date = Date.parse(trimmed);
    if (Number.isNaN(date)) return undefined;
    ms = date - now;
  }
  return Math.min(MANHWA_RETRY_MAX_MS, Math.max(0, ms));
};

/** The part of `fetch` this needs, so tests can stand in for it. */
export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface ManhwaTransport {
  readonly access: ManhwaAccess;
  /** Bumped each time access settles; a new value means a new session. */
  readonly generation: number;
  /** Opens (or re-opens) access; concurrent calls share one attempt. */
  exchange(): Promise<ManhwaAccess>;
  /**
   * A request with this transport's credentials. Resolves with any answer
   * except 502/503/504 (thrown as ManhwaUnavailableError); the caller checks
   * the rest.
   */
  request(url: string, init?: RequestInit): Promise<Response>;
  /** `request`, then the JSON body of a 2xx answer. */
  requestJson<T = unknown>(url: string, init?: RequestInit): Promise<T>;
  /**
   * Headers for an image the native image loader fetches, or undefined
   * while there is no ready access.
   */
  imageHeaders(url: string): Record<string, string> | undefined;
  dispose(): void;
  /** Ends the session on the server (best effort) and disposes. */
  logout(): Promise<void>;
}

/**
 * One request through the shared limiter, with the app's timeout. A network
 * error is "temporarily unavailable" unless the caller aborted it.
 */
export const sendLimited = (
  limiter: Limiter,
  fetchLike: FetchLike,
  url: string,
  init: RequestInit,
  headers: Record<string, string>,
): Promise<Response> =>
  limiter.run(async () => {
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      MANHWA_REQUEST_TIMEOUT_MS,
    );
    const outer = init.signal;
    const forward = () => controller.abort();
    if (outer?.aborted) controller.abort();
    outer?.addEventListener?.("abort", forward);
    const done = perfRequest("manhwa", url);
    try {
      const response = await fetchLike(url, {
        ...init,
        headers,
        credentials: "omit",
        signal: controller.signal,
      });
      done(response.status);
      return response;
    } catch (error) {
      done("error");
      if (outer?.aborted) throw error;
      throw new ManhwaUnavailableError(undefined, undefined);
    } finally {
      clearTimeout(timeout);
      outer?.removeEventListener?.("abort", forward);
    }
  });

/** The JSON body of a 2xx answer; anything else is a ManhwaHttpError. */
export const jsonBody = async <T>(
  response: Response,
  url: string,
): Promise<T> => {
  if (!response.ok) throw new ManhwaHttpError(response.status);
  // The body streams after the headers: still the network.
  const done = perfRequest("manhwa", url);
  try {
    return (await response.json()) as T;
  } finally {
    done("body");
  }
};
