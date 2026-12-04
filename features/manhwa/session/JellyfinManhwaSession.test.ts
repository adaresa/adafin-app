import { JellyfinManhwaSession } from "./JellyfinManhwaSession";
import { Limiter } from "./limiter";
import {
  ManhwaAccessError,
  ManhwaHttpError,
  ManhwaUnavailableError,
} from "./transport";

const AUTH = 'MediaBrowser Client="Adafin", Token="token"';
const URL = "https://media.example.com/adafin/v1/manhwa/library";

const response = (status: number, body: unknown = {}, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers });

const setup = ({
  authorization = () => AUTH as string | undefined,
  fetch = jest.fn(async () => response(200, { series: [] })),
  hasAccess,
}: {
  authorization?: () => string | undefined;
  fetch?: jest.Mock;
  hasAccess?: () => Promise<boolean>;
} = {}) => {
  const onAccess = jest.fn();
  const session = new JellyfinManhwaSession({
    authorization,
    limiter: new Limiter(2),
    fetch,
    gatewayHeaders: () => ({ "X-Gateway": "yes" }),
    onAccess,
    hasAccess,
  });
  return { session, fetch, onAccess };
};

describe("JellyfinManhwaSession", () => {
  test("is ready at once with a Jellyfin token: no exchange is sent", async () => {
    const { session, fetch, onAccess } = setup();
    await expect(session.exchange()).resolves.toEqual({ state: "ready" });
    expect(onAccess).toHaveBeenCalledWith({ state: "ready" });
    expect(session.generation).toBe(1);
    // Asking again changes nothing.
    await session.exchange();
    expect(onAccess).toHaveBeenCalledTimes(1);
    expect(fetch).not.toHaveBeenCalled();
  });

  test("sends Jellyfin's authorization with the gateway's headers and no cookies", async () => {
    const { session, fetch } = setup();
    await session.exchange();
    await expect(session.requestJson(URL)).resolves.toEqual({ series: [] });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(URL);
    expect(init).toMatchObject({
      credentials: "omit",
      headers: {
        "X-Gateway": "yes",
        Accept: "application/json",
        Authorization: AUTH,
      },
    });
    expect(session.imageHeaders("u")).toEqual({
      "X-Gateway": "yes",
      Authorization: AUTH,
    });
  });

  test("502, 503 and 504 are temporarily unavailable; other answers pass", async () => {
    const fetch = jest
      .fn()
      .mockResolvedValueOnce(response(503, {}, { "Retry-After": "2" }))
      .mockResolvedValueOnce(response(404));
    const { session } = setup({ fetch });
    await session.exchange();
    await expect(session.request(URL)).rejects.toEqual(
      new ManhwaUnavailableError(503, 2_000),
    );
    await expect(session.requestJson(URL)).rejects.toEqual(
      new ManhwaHttpError(404),
    );
  });

  test("a network error is temporarily unavailable", async () => {
    const fetch = jest.fn().mockRejectedValue(new TypeError("offline"));
    const { session } = setup({ fetch });
    await expect(session.request(URL)).rejects.toBeInstanceOf(
      ManhwaUnavailableError,
    );
  });

  test("without a token it is refused and sends nothing", async () => {
    const { session, fetch } = setup({ authorization: () => undefined });
    await expect(session.exchange()).resolves.toEqual({
      state: "denied",
      reason: "no_token",
    });
    await expect(session.request(URL)).rejects.toBeInstanceOf(
      ManhwaAccessError,
    );
    expect(session.imageHeaders("u")).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  test("after logout nothing more is sent", async () => {
    const { session, fetch } = setup();
    await session.exchange();
    await session.logout();
    await expect(session.request(URL)).rejects.toBeInstanceOf(
      ManhwaAccessError,
    );
    expect(session.imageHeaders("u")).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  describe("with an access check", () => {
    test("is ready when the profile has something to read; calls share one check", async () => {
      const hasAccess = jest.fn(async () => true);
      const { session, onAccess } = setup({ hasAccess });
      expect(session.access).toEqual({ state: "connecting" });
      const [first, second] = await Promise.all([
        session.exchange(),
        session.exchange(),
      ]);
      expect(first).toEqual({ state: "ready" });
      expect(second).toEqual({ state: "ready" });
      expect(hasAccess).toHaveBeenCalledTimes(1);
      expect(onAccess).toHaveBeenCalledTimes(1);
    });

    test("a profile with nothing to read is not enabled, which hides Read", async () => {
      const { session } = setup({ hasAccess: async () => false });
      await expect(session.exchange()).resolves.toEqual({
        state: "not_enabled",
      });
    });

    test("an outage is unavailable, worth another try; a 401 is denied", async () => {
      const outage = setup({
        hasAccess: async () => {
          throw new ManhwaUnavailableError(503, undefined);
        },
      });
      await expect(outage.session.exchange()).resolves.toEqual({
        state: "unavailable",
      });
      const refused = setup({
        hasAccess: async () => {
          throw new ManhwaHttpError(401);
        },
      });
      await expect(refused.session.exchange()).resolves.toEqual({
        state: "denied",
        reason: "unauthorized",
      });
    });

    test("without a token nothing is asked", async () => {
      const hasAccess = jest.fn(async () => true);
      const { session } = setup({ authorization: () => undefined, hasAccess });
      await expect(session.exchange()).resolves.toMatchObject({
        state: "denied",
      });
      expect(hasAccess).not.toHaveBeenCalled();
    });
  });
});
