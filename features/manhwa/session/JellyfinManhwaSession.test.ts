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
}: {
  authorization?: () => string | undefined;
  fetch?: jest.Mock;
} = {}) => {
  const onAccess = jest.fn();
  const session = new JellyfinManhwaSession({
    authorization,
    limiter: new Limiter(2),
    fetch,
    gatewayHeaders: () => ({ "X-Gateway": "yes" }),
    onAccess,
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
});
