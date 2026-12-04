import {
  ManhwaAccessError,
  ManhwaHttpError,
  ManhwaUnavailableError,
} from "@/features/manhwa/session/ManhwaSession";
import type { ProgressEntry } from "./progressQueue";
import { progressSender } from "./progressSenders";

const KOMGA = "https://media.example.com/manhwa/api/v1";

const ENTRY: ProgressEntry = {
  serverKey: "https://media.example.com",
  userId: "user-1",
  bookId: "BOOK1",
  seriesId: "SERIES1",
  position: 120,
  pagesCount: 120,
  modified: "2026-12-01T10:00:00.000Z",
  href: "120.jpg",
  mediaType: "image/jpeg",
};

describe("progressSender", () => {
  test("PUTs the progression with the read's own time, through the session", async () => {
    const request = jest.fn(async () => ({ status: 204 }) as Response);
    const result = await progressSender(request, KOMGA, "device-1")(ENTRY);

    expect(result).toEqual({ kind: "status", status: 204 });
    expect(request).toHaveBeenCalledWith(`${KOMGA}/books/BOOK1/progression`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        modified: "2026-12-01T10:00:00.000Z",
        device: { id: "device-1", name: "Adafin" },
        locator: {
          href: "120.jpg",
          type: "image/jpeg",
          locations: { position: 120 },
        },
      }),
    });
  });

  test("passes the server's answer on, 409 included", async () => {
    const send = progressSender(
      async () => ({ status: 409 }) as Response,
      KOMGA,
      "device-1",
    );
    await expect(send(ENTRY)).resolves.toEqual({
      kind: "status",
      status: 409,
    });
  });

  test("an outage keeps the write for later, honouring Retry-After", async () => {
    const send = progressSender(
      async () => {
        throw new ManhwaUnavailableError(503, 2_000);
      },
      KOMGA,
      "device-1",
    );
    await expect(send(ENTRY)).resolves.toEqual({
      kind: "unavailable",
      retryAfterMs: 2_000,
    });
  });

  test("a session that is gone or could not be renewed keeps the write", async () => {
    const gone = progressSender(
      async () => {
        throw new ManhwaAccessError({ state: "unavailable" });
      },
      KOMGA,
      "device-1",
    );
    await expect(gone(ENTRY)).resolves.toEqual({ kind: "no_session" });

    const refused = progressSender(
      async () => {
        throw new ManhwaHttpError(401);
      },
      KOMGA,
      "device-1",
    );
    await expect(refused(ENTRY)).resolves.toEqual({
      kind: "status",
      status: 401,
    });
  });
});
