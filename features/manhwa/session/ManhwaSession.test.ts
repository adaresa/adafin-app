import { Limiter } from "./limiter";
import {
  type FetchLike,
  ManhwaAccessError,
  ManhwaHttpError,
  ManhwaSession,
  ManhwaUnavailableError,
  parseRetryAfter,
  SESSION_HEADER,
} from "./ManhwaSession";
import { isManhwaTabVisible } from "./state";

const EXCHANGE = "https://media.example.com/manhwa-auth/native/exchange";
const LIBRARY = "https://media.example.com/manhwa-auth/v1/library";
const LOGOUT = "https://media.example.com/manhwa-auth/logout";
const SID_A = "A".repeat(43);
const SID_B = "B".repeat(43);

interface Reply {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
}

const response = ({ status, body = "", headers = {} }: Reply): Response => {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (name: string) => headers[name] ?? null },
    text: async () => text,
    json: async () => JSON.parse(text),
  } as unknown as Response;
};

type Call = { url: string; init: RequestInit };

/**
 * A server double: each URL answers from its own queue, the last answer
 * repeating. An Error in the queue is thrown as a network failure.
 */
const server = (routes: Record<string, (Reply | Error)[]>) => {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init = {}) => {
    calls.push({ url, init });
    const queue = routes[url];
    if (!queue) throw new Error(`unexpected ${url}`);
    const next = queue.length > 1 ? queue.shift()! : queue[0];
    if (next instanceof Error) throw next;
    return response(next);
  };
  const to = (url: string) => calls.filter((call) => call.url === url);
  const headers = (call: Call) => call.init.headers as Record<string, string>;
  return { fetch, calls, to, headers };
};

const linked = (session: string, isLinked = true): Reply => ({
  status: 200,
  body: { linked: isLinked, session },
});

const setup = (
  routes: Record<string, (Reply | Error)[]>,
  { limit = 4 }: { limit?: number } = {},
) => {
  const double = server(routes);
  const sleeps: number[] = [];
  const accesses: string[] = [];
  const session = new ManhwaSession({
    exchangeUrl: EXCHANGE,
    token: () => "jellyfin-token",
    limiter: new Limiter(limit),
    fetch: double.fetch,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    onAccess: (access) => accesses.push(access.state),
  });
  return { ...double, session, sleeps, accesses };
};

describe("the exchange", () => {
  test("trades the Jellyfin token for a session, with no cookie or body", async () => {
    const { session, to, headers } = setup({ [EXCHANGE]: [linked(SID_A)] });

    await expect(session.exchange()).resolves.toEqual({ state: "ready" });

    const [call] = to(EXCHANGE);
    expect(call.init.method).toBe("POST");
    expect(call.init.credentials).toBe("omit");
    expect(call.init.body).toBeUndefined();
    expect(headers(call)).toMatchObject({
      Authorization: "Bearer jellyfin-token",
      Origin: "https://media.example.com",
    });
    expect(headers(call)[SESSION_HEADER]).toBeUndefined();
  });

  test("linked: false is the 'ask the server owner' state", async () => {
    const { session } = setup({ [EXCHANGE]: [linked(SID_A, false)] });
    await expect(session.exchange()).resolves.toEqual({ state: "unlinked" });
  });

  test("403 profile_not_enabled hides the tab for this user", async () => {
    const { session } = setup({
      [EXCHANGE]: [
        { status: 403, body: { message: "x", reason: "profile_not_enabled" } },
      ],
    });
    await expect(session.exchange()).resolves.toEqual({ state: "not_enabled" });
  });

  test("any other 403 is denied, keeping its reason, without retrying", async () => {
    const { session, to } = setup({
      [EXCHANGE]: [
        { status: 403, body: { message: "x", reason: "upstream_http_401" } },
      ],
    });
    await expect(session.exchange()).resolves.toEqual({
      state: "denied",
      reason: "upstream_http_401",
    });
    expect(to(EXCHANGE)).toHaveLength(1);
  });

  test("503 waits as long as Retry-After says, then tries again", async () => {
    const { session, sleeps } = setup({
      [EXCHANGE]: [
        {
          status: 503,
          body: { message: "x" },
          headers: { "Retry-After": "2" },
        },
        linked(SID_A),
      ],
    });
    await expect(session.exchange()).resolves.toEqual({ state: "ready" });
    expect(sleeps).toEqual([2000]);
  });

  test("network errors back off, and give up as unavailable", async () => {
    const { session, sleeps, to } = setup({
      [EXCHANGE]: [new TypeError("Network request failed")],
    });
    await expect(session.exchange()).resolves.toEqual({ state: "unavailable" });
    expect(to(EXCHANGE)).toHaveLength(3);
    expect(sleeps).toEqual([1000, 2000]);
  });

  test("a 200 without a well-formed session is not accepted", async () => {
    const { session } = setup({
      [EXCHANGE]: [{ status: 200, body: { linked: true, session: "short" } }],
    });
    await expect(session.exchange()).resolves.toEqual({ state: "unavailable" });
  });

  test("calls made while one is running share it", async () => {
    const { session, to } = setup({ [EXCHANGE]: [linked(SID_A)] });
    await Promise.all([session.exchange(), session.exchange()]);
    expect(to(EXCHANGE)).toHaveLength(1);
  });

  test("reports each settled exchange", async () => {
    const { session, accesses } = setup({
      [EXCHANGE]: [
        { status: 403, body: { reason: "profile_not_enabled" } },
        linked(SID_A),
      ],
    });
    await session.exchange();
    await session.exchange();
    expect(accesses).toEqual(["not_enabled", "ready"]);
  });
});

describe("requests", () => {
  test("carry the session header and never cookies", async () => {
    const { session, to, headers } = setup({
      [EXCHANGE]: [linked(SID_A)],
      [LIBRARY]: [{ status: 200, body: { series: [] } }],
    });
    await expect(session.requestJson(LIBRARY)).resolves.toEqual({ series: [] });
    const [call] = to(LIBRARY);
    expect(headers(call)[SESSION_HEADER]).toBe(SID_A);
    expect(call.init.credentials).toBe("omit");
    expect(headers(call).Cookie).toBeUndefined();
  });

  test("a 401 re-exchanges once and retries with the new session", async () => {
    const { session, to, headers } = setup({
      [EXCHANGE]: [linked(SID_A), linked(SID_B)],
      [LIBRARY]: [{ status: 401 }, { status: 200, body: { series: [] } }],
    });
    await expect(session.requestJson(LIBRARY)).resolves.toEqual({ series: [] });
    expect(to(EXCHANGE)).toHaveLength(2);
    expect(to(LIBRARY).map((call) => headers(call)[SESSION_HEADER])).toEqual([
      SID_A,
      SID_B,
    ]);
  });

  test("requests failing together share one re-exchange", async () => {
    const { session, to } = setup({
      [EXCHANGE]: [linked(SID_A), linked(SID_B)],
      [LIBRARY]: [
        { status: 401 },
        { status: 401 },
        { status: 401 },
        { status: 200, body: {} },
      ],
    });
    await session.exchange();
    await Promise.all([
      session.requestJson(LIBRARY),
      session.requestJson(LIBRARY),
      session.requestJson(LIBRARY),
    ]);
    // The first exchange plus exactly one renewal.
    expect(to(EXCHANGE)).toHaveLength(2);
  });

  test("a second 401 after the renewal is an error, not another exchange", async () => {
    const { session, to } = setup({
      [EXCHANGE]: [linked(SID_A), linked(SID_B)],
      [LIBRARY]: [{ status: 401 }],
    });
    await expect(session.request(LIBRARY)).rejects.toEqual(
      new ManhwaHttpError(401),
    );
    expect(to(EXCHANGE)).toHaveLength(2);
  });

  test("a renewal refused with 403 moves the access state", async () => {
    const { session } = setup({
      [EXCHANGE]: [
        linked(SID_A),
        { status: 403, body: { reason: "profile_not_enabled" } },
      ],
      [LIBRARY]: [{ status: 401 }],
    });
    const failure = await session.request(LIBRARY).catch((error) => error);
    expect(failure).toBeInstanceOf(ManhwaAccessError);
    expect(failure.access).toEqual({ state: "not_enabled" });
    expect(session.access).toEqual({ state: "not_enabled" });
  });

  test("503 is temporarily unavailable, with its Retry-After", async () => {
    const { session, to } = setup({
      [EXCHANGE]: [linked(SID_A)],
      [LIBRARY]: [{ status: 503, headers: { "Retry-After": "2" } }],
    });
    const failure = await session.request(LIBRARY).catch((error) => error);
    expect(failure).toBeInstanceOf(ManhwaUnavailableError);
    expect(failure.retryAfterMs).toBe(2000);
    // Never a reason to drop the session.
    expect(to(EXCHANGE)).toHaveLength(1);
    expect(session.access).toEqual({ state: "ready" });
  });

  test("no request is sent for a profile that is not linked", async () => {
    const { session, to } = setup({
      [EXCHANGE]: [linked(SID_A, false)],
      [LIBRARY]: [{ status: 200, body: {} }],
    });
    await expect(session.request(LIBRARY)).rejects.toBeInstanceOf(
      ManhwaAccessError,
    );
    expect(to(LIBRARY)).toHaveLength(0);
  });

  test("errors never carry the session ID", async () => {
    const { session } = setup({
      [EXCHANGE]: [linked(SID_A)],
      [LIBRARY]: [{ status: 503 }, { status: 500 }],
    });
    for (const call of [
      () => session.request(LIBRARY),
      () => session.requestJson(LIBRARY),
    ]) {
      const failure = (await call().catch((error) => error)) as Error;
      expect(`${failure.message} ${failure.stack}`).not.toContain(SID_A);
    }
  });

  test("stay within the server's request budget", async () => {
    let running = 0;
    let peak = 0;
    const exchange = server({ [EXCHANGE]: [linked(SID_A)] });
    const session = new ManhwaSession({
      exchangeUrl: EXCHANGE,
      token: () => "t",
      limiter: new Limiter(2),
      fetch: async (url, init) => {
        if (url === EXCHANGE) return exchange.fetch(url, init);
        running += 1;
        peak = Math.max(peak, running);
        await new Promise((resolve) => setTimeout(resolve, 5));
        running -= 1;
        return response({ status: 200, body: {} });
      },
    });
    await Promise.all(
      Array.from({ length: 6 }, () => session.requestJson(LIBRARY)),
    );
    expect(peak).toBe(2);
  });
});

describe("ending the session", () => {
  test("logout posts the session to the bridge and forgets it", async () => {
    const { session, to, headers } = setup({
      [EXCHANGE]: [linked(SID_A)],
      [LOGOUT]: [{ status: 204 }],
    });
    await session.exchange();
    await session.logout();

    const [call] = to(LOGOUT);
    expect(call.init.method).toBe("POST");
    expect(call.init.credentials).toBe("omit");
    expect(headers(call)).toMatchObject({
      [SESSION_HEADER]: SID_A,
      Origin: "https://media.example.com",
    });
    expect(session.imageHeaders(LIBRARY)).toBeUndefined();
  });

  test("a logout failure is swallowed", async () => {
    const { session } = setup({
      [EXCHANGE]: [linked(SID_A)],
      [LOGOUT]: [new TypeError("offline")],
    });
    await session.exchange();
    await expect(session.logout()).resolves.toBeUndefined();
  });

  test("a session opened after sign-out began is ended too", async () => {
    let answer: (reply: Response) => void = () => {};
    const double = server({ [LOGOUT]: [{ status: 204 }] });
    const session = new ManhwaSession({
      exchangeUrl: EXCHANGE,
      token: () => "t",
      limiter: new Limiter(4),
      fetch: (url, init) =>
        url === EXCHANGE
          ? new Promise<Response>((resolve) => {
              answer = resolve;
            })
          : double.fetch(url, init),
    });
    const exchanging = session.exchange();
    await session.logout();
    answer(response(linked(SID_A)));
    await exchanging;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(double.to(LOGOUT)).toHaveLength(1);
    expect(double.headers(double.to(LOGOUT)[0])[SESSION_HEADER]).toBe(SID_A);
  });
});

describe("parseRetryAfter", () => {
  test("reads seconds and HTTP dates, capped", () => {
    expect(parseRetryAfter("2")).toBe(2000);
    expect(parseRetryAfter("100000")).toBe(30_000);
    const now = Date.parse("2026-12-01T12:00:00Z");
    expect(parseRetryAfter("Tue, 01 Dec 2026 12:00:05 GMT", now)).toBe(5000);
    expect(parseRetryAfter("Tue, 01 Dec 2026 11:00:00 GMT", now)).toBe(0);
    expect(parseRetryAfter("soon")).toBeUndefined();
    expect(parseRetryAfter(null)).toBeUndefined();
  });
});

describe("isManhwaTabVisible", () => {
  test("never without the server offering manhwa", () => {
    expect(isManhwaTabVisible(false, "ready", "enabled")).toBe(false);
  });

  test.each([
    ["ready", undefined, true],
    ["unlinked", undefined, true],
    ["not_enabled", "enabled", false],
    ["denied", "enabled", false],
    // Unavailable shows the tab with its retry state...
    ["unavailable", undefined, true],
    ["unavailable", "enabled", true],
    // ...unless this profile was last refused.
    ["unavailable", "not_enabled", false],
    // Before the first answer: as last time, hidden for a profile never seen.
    ["connecting", "enabled", true],
    ["connecting", "not_enabled", false],
    ["connecting", undefined, false],
  ] as const)("%s, last known %s → %s", (state, lastKnown, visible) => {
    expect(isManhwaTabVisible(true, state, lastKnown)).toBe(visible);
  });
});
