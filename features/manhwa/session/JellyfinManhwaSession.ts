/**
 * The manhwa transport: the Adafin plugin's routes and Jellyfin's own, with
 * the Jellyfin sign-in the rest of the app uses. With a token, access is
 * ready once `hasAccess` says this profile has something to read; a profile
 * with nothing (no Books library of its own) is `not_enabled`, and Read is
 * hidden for it, as the bridge's refusal hid it.
 *
 * A 401 is not renewed here: it means the Jellyfin token is gone, which the
 * app's Jellyfin sign-out handling deals with. 502/503/504 and network errors
 * are "temporarily unavailable".
 */
import type { Limiter } from "./limiter";
import {
  type FetchLike,
  jsonBody,
  type ManhwaAccess,
  ManhwaAccessError,
  ManhwaHttpError,
  type ManhwaTransport,
  ManhwaUnavailableError,
  parseRetryAfter,
  sendLimited,
  UNAVAILABLE_STATUSES,
} from "./transport";

export interface JellyfinManhwaSessionOptions {
  /** Jellyfin's `Authorization` header value, read for every request. */
  authorization: () => string | undefined;
  limiter: Limiter;
  fetch?: FetchLike;
  /** Gateway headers configured for the URL's server, if any. */
  gatewayHeaders?: (url: string) => Record<string, string> | undefined;
  onAccess?: (access: ManhwaAccess) => void;
  /** Whether this profile has anything to read; without it, a token is enough. */
  hasAccess?: (session: ManhwaTransport) => Promise<boolean>;
}

export class JellyfinManhwaSession implements ManhwaTransport {
  readonly #options: JellyfinManhwaSessionOptions;
  readonly #fetch: FetchLike;
  #access: ManhwaAccess = { state: "connecting" };
  #generation = 0;
  #disposed = false;
  #checking: Promise<ManhwaAccess> | undefined;

  constructor(options: JellyfinManhwaSessionOptions) {
    this.#options = options;
    this.#fetch = options.fetch ?? ((url, init) => fetch(url, init));
  }

  get access(): ManhwaAccess {
    return this.#access;
  }

  get generation(): number {
    return this.#generation;
  }

  /** Refused without a token; else what `hasAccess` says. Calls share one check. */
  exchange(): Promise<ManhwaAccess> {
    if (this.#disposed) return Promise.resolve(this.#access);
    if (!this.#options.authorization()) {
      return Promise.resolve(
        this.#settle({ state: "denied", reason: "no_token" }),
      );
    }
    const hasAccess = this.#options.hasAccess;
    if (!hasAccess) return Promise.resolve(this.#settle({ state: "ready" }));
    this.#checking ??= hasAccess(this)
      .then(
        (yes): ManhwaAccess =>
          yes ? { state: "ready" } : { state: "not_enabled" },
        (error: unknown): ManhwaAccess => {
          if (error instanceof ManhwaHttpError && error.status === 401) {
            return { state: "denied", reason: "unauthorized" };
          }
          if (error instanceof ManhwaAccessError) return error.access;
          return { state: "unavailable" };
        },
      )
      .then((access) => (this.#disposed ? this.#access : this.#settle(access)))
      .finally(() => {
        this.#checking = undefined;
      });
    return this.#checking;
  }

  #settle(access: ManhwaAccess): ManhwaAccess {
    if (access.state !== this.#access.state) {
      this.#access = access;
      this.#generation += 1;
      this.#options.onAccess?.(access);
    }
    return this.#access;
  }

  #headers(url: string, init?: RequestInit): Record<string, string> {
    const authorization = this.#options.authorization();
    if (this.#disposed || !authorization) {
      throw new ManhwaAccessError(
        this.#disposed ? this.#access : { state: "denied", reason: "no_token" },
      );
    }
    return {
      ...this.#options.gatewayHeaders?.(url),
      ...(init?.headers as Record<string, string> | undefined),
      Authorization: authorization,
    };
  }

  async request(url: string, init: RequestInit = {}): Promise<Response> {
    const response = await sendLimited(
      this.#options.limiter,
      this.#fetch,
      url,
      init,
      this.#headers(url, init),
    );
    if (UNAVAILABLE_STATUSES.has(response.status)) {
      throw new ManhwaUnavailableError(
        response.status,
        parseRetryAfter(response.headers.get("Retry-After")),
      );
    }
    return response;
  }

  async requestJson<T = unknown>(url: string, init?: RequestInit): Promise<T> {
    const response = await this.request(url, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init?.headers as Record<string, string> | undefined),
      },
    });
    return jsonBody<T>(response, url);
  }

  imageHeaders(url: string): Record<string, string> | undefined {
    if (this.#disposed || this.#access.state !== "ready") return undefined;
    const authorization = this.#options.authorization();
    if (!authorization) return undefined;
    return {
      ...this.#options.gatewayHeaders?.(url),
      Authorization: authorization,
    };
  }

  dispose() {
    this.#disposed = true;
  }

  /** The Jellyfin session is the app's; only this object ends. */
  async logout(): Promise<void> {
    this.dispose();
  }
}
