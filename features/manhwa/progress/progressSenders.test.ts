import {
  ManhwaHttpError,
  ManhwaUnavailableError,
} from "@/features/manhwa/session/transport";
import type { ProgressEntry } from "./progressQueue";
import {
  jellyfinTime,
  userDataBody,
  userDataProgressSender,
} from "./progressSenders";

const JELLYFIN = "https://media.example.com/jellyfin";
const URL = `${JELLYFIN}/UserItems/c1/UserData`;

const ENTRY: ProgressEntry = {
  serverKey: "https://media.example.com/jellyfin",
  userId: "user-1",
  bookId: "c1",
  seriesId: "s1",
  // Page 4 of 12, 1-based in the app.
  position: 4,
  pagesCount: 12,
  modified: "2026-12-03T21:14:05.000Z",
  href: "",
  mediaType: "image/jpeg",
};

const answer = (status: number, body: unknown = {}) =>
  ({
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  }) as Response;

describe("userDataBody", () => {
  test("a page in progress is its 0-based page in ticks, with the read's own time", () => {
    expect(userDataBody(ENTRY)).toEqual({
      PlaybackPositionTicks: 30_000,
      LastPlayedDate: "2026-12-03T21:14:05.000Z",
    });
    expect(userDataBody({ ...ENTRY, position: 1 })).toEqual({
      PlaybackPositionTicks: 0,
      LastPlayedDate: ENTRY.modified,
    });
  });

  test("the last page finishes the chapter: Played, at 0", () => {
    expect(userDataBody({ ...ENTRY, position: 12 })).toEqual({
      Played: true,
      PlaybackPositionTicks: 0,
      LastPlayedDate: ENTRY.modified,
    });
  });
});

describe("jellyfinTime", () => {
  test("reads Jellyfin's seven fractional digits, and a time without a zone as UTC", () => {
    expect(jellyfinTime("2026-12-03T21:14:05.1234567Z")).toBe(
      Date.parse("2026-12-03T21:14:05.123Z"),
    );
    expect(jellyfinTime("2026-12-03T21:14:05.1234567")).toBe(
      Date.parse("2026-12-03T21:14:05.123Z"),
    );
    expect(jellyfinTime("2026-12-03T22:14:05+01:00")).toBe(
      Date.parse("2026-12-03T21:14:05Z"),
    );
    expect(jellyfinTime(undefined)).toBeNaN();
    expect(jellyfinTime("soon")).toBeNaN();
  });
});

describe("userDataProgressSender", () => {
  test("posts the read to the chapter's user data when the server's is older", async () => {
    const request = jest
      .fn()
      .mockResolvedValueOnce(
        answer(200, { LastPlayedDate: "2026-12-02T10:00:00.0000000Z" }),
      )
      .mockResolvedValueOnce(answer(200));

    await expect(
      userDataProgressSender(request, JELLYFIN)(ENTRY),
    ).resolves.toEqual({ kind: "status", status: 200 });
    expect(request.mock.calls).toEqual([
      [URL, { method: "GET", headers: { Accept: "application/json" } }],
      [
        URL,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            PlaybackPositionTicks: 30_000,
            LastPlayedDate: ENTRY.modified,
          }),
        },
      ],
    ]);
  });

  test("a never-read chapter takes the read", async () => {
    const request = jest
      .fn()
      .mockResolvedValueOnce(answer(200, { Played: false }))
      .mockResolvedValueOnce(answer(200));
    await expect(
      userDataProgressSender(request, JELLYFIN)(ENTRY),
    ).resolves.toEqual({ kind: "status", status: 200 });
    expect(request).toHaveBeenCalledTimes(2);
  });

  test("a newer read elsewhere wins: nothing is sent, and it counts as a 409", async () => {
    const request = jest
      .fn()
      .mockResolvedValueOnce(
        answer(200, { LastPlayedDate: "2026-12-03T21:14:05.0010000Z" }),
      );
    await expect(
      userDataProgressSender(request, JELLYFIN)(ENTRY),
    ).resolves.toEqual({ kind: "status", status: 409 });
    expect(request).toHaveBeenCalledTimes(1);
  });

  test("a chapter gone from the server is its 404", async () => {
    const request = jest.fn().mockResolvedValueOnce(answer(404));
    await expect(
      userDataProgressSender(request, JELLYFIN)(ENTRY),
    ).resolves.toEqual({ kind: "status", status: 404 });
  });

  test("an outage keeps the read for later; no token is no session", async () => {
    const outage = jest.fn(async () => {
      throw new ManhwaUnavailableError(503, 2_000);
    });
    await expect(
      userDataProgressSender(outage, JELLYFIN)(ENTRY),
    ).resolves.toEqual({ kind: "unavailable", retryAfterMs: 2_000 });

    const refused = jest.fn(async () => {
      throw new ManhwaHttpError(401);
    });
    await expect(
      userDataProgressSender(refused, JELLYFIN)(ENTRY),
    ).resolves.toEqual({ kind: "status", status: 401 });

    const none = jest.fn(async () => {
      throw new Error("no session");
    });
    await expect(
      userDataProgressSender(none, JELLYFIN)(ENTRY),
    ).resolves.toEqual({ kind: "no_session" });
  });
});
