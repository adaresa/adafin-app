/**
 * The bridge session behind the Manhwa tab (app-v1-spec §2.1, §2.8, §3.2).
 *
 * - The Jellyfin token is exchanged for a bridge session. The session ID lives
 *   in this object's private field only: never on disk, never in a log, never
 *   in an error message. A cold start costs one exchange.
 * - Every bridge and reading-service request carries it as X-Manhwa-Session
 *   and is sent without cookies (`credentials: "omit"`): the bridge refuses a
 *   request that carries both, and the app never wants the browser cookie.
 * - A 401 triggers one re-exchange, shared by every request that failed at the
 *   same time, and the request is retried once.
 * - 503 (with Retry-After), 502, 504 and network errors mean "temporarily
 *   unavailable": retried with backoff, and never a reason to sign out.
 * - 403 from the exchange is definite: `profile_not_enabled` hides the tab for
 *   this user, any other reason defers to Jellyfin's own sign-out handling.
 */
import {
  MANHWA_EXCHANGE_ATTEMPTS,
  MANHWA_REQUEST_TIMEOUT_MS,
  MANHWA_RETRY_BASE_MS,
  MANHWA_RETRY_MAX_MS,
} from "@/constants/Manhwa";
import { perfRequest } from "@/utils/perf/trace";
import type { Limiter } from "./limiter";

export const SESSION_HEADER = "X-Manhwa-Session";

/** The bridge's session IDs: 32 random bytes, base64url. */
const SESSION_ID = /^[A-Za-z0-9_-]{43}$/;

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

const UNAVAILABLE_STATUSES = new Set([502, 503, 504]);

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

export type ExchangeOutcome =
  | { kind: "session"; sessionId: string; linked: boolean }
  | { kind: "forbidden"; reason: string }
  | { kind: "retry"; retryAfterMs?: number }
  | { kind: "failed" };

/** What one exchange answer means. `body` is the raw response text. */
export const classifyExchange = (
  status: number,
  body: string,
  retryAfter: string | null,
): ExchangeOutcome => {
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    json = undefined;
  }
  const record =
    typeof json === "object" && json !== null
      ? (json as Record<string, unknown>)
      : {};

  if (status === 200) {
    const session = record.session;
    if (typeof session !== "string" || !SESSION_ID.test(session)) {
      return { kind: "failed" };
    }
    return {
      kind: "session",
      sessionId: session,
      linked: record.linked === true,
    };
  }
  if (status === 403) {
    return {
      kind: "forbidden",
      reason: typeof record.reason === "string" ? record.reason : "unknown",
    };
  }
  if (status === 429 || UNAVAILABLE_STATUSES.has(status) || status >= 500) {
    return { kind: "retry", retryAfterMs: parseRetryAfter(retryAfter) };
  }
  return { kind: "failed" };
};

export const accessForForbidden = (reason: string): ManhwaAccess =>
  reason === "profile_not_enabled"
    ? { state: "not_enabled" }
    : { state: "denied", reason };

/** The part of `fetch` this needs, so tests can stand in for it. */
export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface ManhwaSessionOptions {
  exchangeUrl: string;
  /** The Jellyfin access token, read when an exchange runs. */
  token: () => string | undefined;
  limiter: Limiter;
  fetch?: FetchLike;
  /** Gateway headers configured for the URL's server, if any. */
  gatewayHeaders?: (url: string) => Record<string, string> | undefined;
  sleep?: (ms: number) => Promise<void>;
  /** Called after every exchange settles, and on dispose. */
  onAccess?: (access: ManhwaAccess) => void;
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export class ManhwaSession {
  readonly exchangeUrl: string;
  /** The bridge's uniform POST check wants the public origin. */
  readonly origin: string;
  readonly #logoutUrl: string;
  readonly #options: ManhwaSessionOptions;
  readonly #fetch: FetchLike;
  readonly #sleep: (ms: number) => Promise<void>;

  #sessionId: string | null = null;
  #access: ManhwaAccess = { state: "connecting" };
  #exchanging: Promise<ManhwaAccess> | null = null;
  /** Bumped each time an exchange settles; tells a stale 401 from a fresh one. */
  #generation = 0;
  #disposed = false;

  constructor(options: ManhwaSessionOptions) {
    this.#options = options;
    this.exchangeUrl = options.exchangeUrl;
    const url = new URL(options.exchangeUrl);
    this.origin = `${url.protocol}//${url.host}`;
    // The bridge's logout sits beside its exchange routes:
    // /manhwa-auth/native/exchange → /manhwa-auth/logout.
    this.#logoutUrl = new URL("../logout", options.exchangeUrl).toString();
    this.#fetch = options.fetch ?? ((url, init) => fetch(url, init));
    this.#sleep = options.sleep ?? defaultSleep;
  }

  get access(): ManhwaAccess {
    return this.#access;
  }

  /** Bumped by each settled exchange; a new value means a new session. */
  get generation(): number {
    return this.#generation;
  }

  /**
   * Exchanges the Jellyfin token for a bridge session. Concurrent calls share
   * one exchange.
   */
  exchange(): Promise<ManhwaAccess> {
    if (this.#disposed) return Promise.resolve(this.#access);
    if (!this.#exchanging) {
      this.#exchanging = this.#runExchange().finally(() => {
        this.#exchanging = null;
      });
    }
    return this.#exchanging;
  }

  async #runExchange(): Promise<ManhwaAccess> {
    let access: ManhwaAccess = { state: "unavailable" };
    for (let attempt = 0; attempt < MANHWA_EXCHANGE_ATTEMPTS; attempt++) {
      const outcome = await this.#exchangeOnce();
      if (this.#disposed) return this.#access;

      if (outcome.kind === "session") {
        this.#sessionId = outcome.sessionId;
        access = { state: outcome.linked ? "ready" : "unlinked" };
        break;
      }
      this.#sessionId = null;
      if (outcome.kind === "forbidden") {
        access = accessForForbidden(outcome.reason);
        break;
      }
      if (outcome.kind === "failed") break;
      if (attempt < MANHWA_EXCHANGE_ATTEMPTS - 1) {
        await this.#sleep(
          outcome.retryAfterMs ??
            Math.min(MANHWA_RETRY_MAX_MS, MANHWA_RETRY_BASE_MS * 2 ** attempt),
        );
        if (this.#disposed) return this.#access;
      }
    }
    this.#settle(access);
    return access;
  }

  async #exchangeOnce(): Promise<ExchangeOutcome> {
    const token = this.#options.token();
    if (!token) return { kind: "forbidden", reason: "no_token" };
    const done = perfRequest("manhwa", this.exchangeUrl);
    try {
      const response = await this.#fetch(this.exchangeUrl, {
        method: "POST",
        headers: {
          ...this.#options.gatewayHeaders?.(this.exchangeUrl),
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
          Origin: this.origin,
        },
        credentials: "omit",
      });
      const outcome = classifyExchange(
        response.status,
        await response.text(),
        response.headers.get("Retry-After"),
      );
      done(response.status);
      if (outcome.kind === "session" && this.#disposed) {
        // Signed out while this was in flight: end the session it opened.
        void this.#postLogout(outcome.sessionId);
      }
      return outcome;
    } catch {
      done("error");
      return { kind: "retry" };
    }
  }

  #settle(access: ManhwaAccess) {
    this.#access = access;
    this.#generation += 1;
    this.#options.onAccess?.(access);
  }

  async #readySession(): Promise<{ id: string; generation: number }> {
    if (
      this.#sessionId &&
      this.#access.state === "ready" &&
      !this.#exchanging
    ) {
      return { id: this.#sessionId, generation: this.#generation };
    }
    const access = await this.exchange();
    if (access.state === "ready" && this.#sessionId) {
      return { id: this.#sessionId, generation: this.#generation };
    }
    throw new ManhwaAccessError(access);
  }

  /** After a 401: one re-exchange, unless one already ran since `generation`. */
  async #renew(generation: number): Promise<string> {
    if (this.#generation === generation) {
      this.#sessionId = null;
      await this.exchange();
    } else if (this.#exchanging) {
      await this.#exchanging;
    }
    if (this.#access.state === "ready" && this.#sessionId) {
      return this.#sessionId;
    }
    throw new ManhwaAccessError(this.#access);
  }

  async #send(
    url: string,
    init: RequestInit,
    sessionId: string,
  ): Promise<Response> {
    return this.#options.limiter.run(async () => {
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
        const response = await this.#fetch(url, {
          ...init,
          headers: {
            ...this.#options.gatewayHeaders?.(url),
            ...(init.headers as Record<string, string> | undefined),
            [SESSION_HEADER]: sessionId,
          },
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
  }

  /**
   * A bridge or reading-service request with the session attached. Resolves
   * with any answer except 401 (handled here) and 502/503/504 (thrown as
   * ManhwaUnavailableError); the caller checks the rest.
   */
  async request(url: string, init: RequestInit = {}): Promise<Response> {
    const { id, generation } = await this.#readySession();
    let response = await this.#send(url, init, id);
    if (response.status === 401) {
      const renewed = await this.#renew(generation);
      response = await this.#send(url, init, renewed);
      if (response.status === 401) throw new ManhwaHttpError(401);
    }
    if (UNAVAILABLE_STATUSES.has(response.status)) {
      throw new ManhwaUnavailableError(
        response.status,
        parseRetryAfter(response.headers.get("Retry-After")),
      );
    }
    return response;
  }

  /** `request`, then the JSON body of a 2xx answer. */
  async requestJson<T = unknown>(url: string, init?: RequestInit): Promise<T> {
    const response = await this.request(url, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init?.headers as Record<string, string> | undefined),
      },
    });
    if (!response.ok) throw new ManhwaHttpError(response.status);
    // The body streams after the headers: still the network.
    const done = perfRequest("manhwa", url);
    try {
      return (await response.json()) as T;
    } finally {
      done("body");
    }
  }

  /**
   * Headers for an image the native image loader fetches (covers), or
   * undefined while there is no ready session.
   */
  imageHeaders(url: string): Record<string, string> | undefined {
    if (!this.#sessionId || this.#access.state !== "ready") return undefined;
    return {
      ...this.#options.gatewayHeaders?.(url),
      [SESSION_HEADER]: this.#sessionId,
    };
  }

  /** The ID would be useless after this object is gone; stops all work. */
  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#sessionId = null;
  }

  /** Ends the session on the bridge (best effort) and disposes. */
  async logout(): Promise<void> {
    const id = this.#sessionId;
    this.dispose();
    if (id) await this.#postLogout(id);
  }

  async #postLogout(sessionId: string): Promise<void> {
    try {
      await this.#fetch(this.#logoutUrl, {
        method: "POST",
        headers: {
          ...this.#options.gatewayHeaders?.(this.#logoutUrl),
          Origin: this.origin,
          [SESSION_HEADER]: sessionId,
        },
        credentials: "omit",
      });
    } catch {
      // Best effort: the bridge evicts idle sessions on its own.
    }
  }
}
