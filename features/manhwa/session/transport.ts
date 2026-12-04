// Every manhwa request goes through this (`JellyfinManhwaSession`).
import {
  MANHWA_REQUEST_TIMEOUT_MS,
  MANHWA_RETRY_MAX_MS,
} from "@/constants/Manhwa";
import { perfRequest } from "@/utils/perf/trace";
import type { Limiter } from "./limiter";

export type ManhwaAccess =
  | { state: "connecting" }
  | { state: "ready" }
  /** Signed in, but this profile has no reading account yet. */
  | { state: "unlinked" }
  | { state: "not_enabled" }
  /** Jellyfin's own 401 handling decides. */
  | { state: "denied"; reason: string }
  /** Worth retrying. */
  | { state: "unavailable" };

export class ManhwaAccessError extends Error {
  constructor(readonly access: ManhwaAccess) {
    super(`Manhwa access: ${access.state}`);
    this.name = "ManhwaAccessError";
  }
}

/** 502, 503, 504 or no answer. */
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

export class ManhwaHttpError extends Error {
  constructor(readonly status: number) {
    super(`Reading service answered ${status}`);
    this.name = "ManhwaHttpError";
  }
}

export const UNAVAILABLE_STATUSES = new Set([502, 503, 504]);

/** Delta-seconds or an HTTP date, capped at MANHWA_RETRY_MAX_MS. */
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

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface ManhwaTransport {
  readonly access: ManhwaAccess;
  /** Bumped each time access settles; a new value means a new session. */
  readonly generation: number;
  /** Concurrent calls share one attempt. */
  exchange(): Promise<ManhwaAccess>;
  /** Resolves with any answer but 502/503/504 (ManhwaUnavailableError). */
  request(url: string, init?: RequestInit): Promise<Response>;
  requestJson<T = unknown>(url: string, init?: RequestInit): Promise<T>;
  /** Undefined while there is no ready access. */
  imageHeaders(url: string): Record<string, string> | undefined;
  dispose(): void;
  /** Best effort, then disposes. */
  logout(): Promise<void>;
}

/** A network error is "unavailable" unless the caller aborted it. */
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
