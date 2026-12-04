import {
  ManhwaAccessError,
  ManhwaHttpError,
  ManhwaUnavailableError,
} from "@/features/manhwa/session/transport";
import { probePage } from "./probe";

const URL = "https://m.example.com/adafin/v1/manhwa/chapters/B/tiles/2?v=v";

const answering = (status: number) => async () =>
  ({ status }) as unknown as Response;
const throwing = (error: unknown) => async () => {
  throw error;
};

describe("probePage", () => {
  test("asks for the image again with GET, the only method the plugin answers", async () => {
    const request = jest.fn(answering(200));
    await probePage(request, URL);
    expect(request).toHaveBeenCalledWith(URL, { method: "GET" });
  });

  test("a page that answers now is retried", async () => {
    await expect(probePage(answering(200), URL)).resolves.toEqual({
      kind: "retry",
    });
  });

  test("404 means the chapter changed on the server, 403 that it is refused", async () => {
    await expect(probePage(answering(404), URL)).resolves.toEqual({
      kind: "chapter_changed",
    });
    await expect(probePage(answering(403), URL)).resolves.toEqual({
      kind: "no_access",
    });
  });

  test("an outage is retried, honouring Retry-After", async () => {
    await expect(
      probePage(throwing(new ManhwaUnavailableError(503, 2_000)), URL),
    ).resolves.toEqual({ kind: "retry", retryAfterMs: 2_000 });
    await expect(probePage(throwing(new TypeError("x")), URL)).resolves.toEqual(
      { kind: "retry" },
    );
  });

  test("a session that could not be renewed is a session problem, not a page one", async () => {
    await expect(
      probePage(throwing(new ManhwaAccessError({ state: "unavailable" })), URL),
    ).resolves.toEqual({ kind: "session" });
    await expect(
      probePage(throwing(new ManhwaHttpError(401)), URL),
    ).resolves.toEqual({ kind: "session" });
  });
});
