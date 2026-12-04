/**
 * Manhwa api 2's transport: the Adafin plugin's routes and Jellyfin's own,
 * with the Jellyfin sign-in the rest of the app uses. There is no exchange
 * and no bridge session, so access is ready as soon as there is a token.
 *
 * A 401 is not renewed here: it means the Jellyfin token is gone, which the
 * app's Jellyfin sign-out handling deals with. 502/503/504 and network errors
 * are "temporarily unavailable", as for api 1.
 */
import type { Limiter } from "./limiter";
import { parseRetryAfter } from "./ManhwaSession";
import {
  type FetchLike,
  jsonBody,
  type ManhwaAccess,
  ManhwaAccessError,
  type ManhwaTransport,
  ManhwaUnavailableError,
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
}

export class JellyfinManhwaSession implements ManhwaTransport {
  readonly #options: JellyfinManhwaSessionOptions;
  readonly #fetch: FetchLike;
  #access: ManhwaAccess = { state: "connecting" };
  #generation = 0;
  #disposed = false;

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

  /** Ready with a token, refused without; nothing to ask the server. */
  exchange(): Promise<ManhwaAccess> {
    if (this.#disposed) return Promise.resolve(this.#access);
    const access: ManhwaAccess = this.#options.authorization()
      ? { state: "ready" }
      : { state: "denied", reason: "no_token" };
    if (access.state !== this.#access.state) {
      this.#access = access;
      this.#generation += 1;
      this.#options.onAccess?.(access);
    }
    return Promise.resolve(access);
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
