import {
  ManhwaHttpError,
  ManhwaUnavailableError,
} from "@/features/manhwa/session/transport";
import type { Catalog } from "./api";
import {
  myRequests,
  nextPoll,
  readableSeries,
  requestProblem,
  settling,
  titleStanding,
} from "./state";

const catalog = (partial: Partial<Catalog>): Catalog => ({
  library: [],
  requests: [],
  ...partial,
});
const nothingReadable = new Map<string, string>();

describe("titleStanding", () => {
  test("a title nobody asked for can be requested", () => {
    expect(
      titleStanding({ id: 1, title: "New" }, catalog({}), nothingReadable),
    ).toEqual({ state: "none" });
  });

  test("follows the request from queued to adding to the library", () => {
    const title = { id: 1, title: "The Series" };
    const asked = (status: "queued" | "checking" | "tracking" | "failed") =>
      catalog({
        requests: [
          { id: 1, title: "The Series", status, requestedAt: 1, mine: true },
        ],
      });
    expect(titleStanding(title, asked("queued"), nothingReadable).state).toBe(
      "requested",
    );
    expect(titleStanding(title, asked("checking"), nothingReadable).state).toBe(
      "adding",
    );
    expect(titleStanding(title, asked("failed"), nothingReadable).state).toBe(
      "failed",
    );
    // Read's series has the same name, written its own way.
    const readable = readableSeries([{ id: "abc", title: "the series!" }]);
    expect(titleStanding(title, asked("tracking"), readable)).toEqual({
      state: "inLibrary",
      seriesId: "abc",
    });
  });

  // The catalog files a title under its group's id; a search finds it under
  // any edition's.
  test("a sibling edition of a tracked series is that series", () => {
    const tracked = catalog({
      library: [{ id: 9, title: "Group Title", editionIds: [9, 12] }],
    });
    expect(
      titleStanding(
        { id: 12, title: "Group Title (Writer)" },
        tracked,
        nothingReadable,
      ).state,
    ).toBe("adding");
    expect(
      titleStanding(
        { id: 12, title: "Other spelling" },
        tracked,
        readableSeries([{ id: "s9", title: "Group Title" }]),
      ),
    ).toEqual({ state: "inLibrary", seriesId: "s9" });
  });

  test("a name shared with a series in Read is not enough to block a request", () => {
    expect(
      titleStanding(
        { id: 5, title: "The Series" },
        catalog({}),
        readableSeries([{ id: "abc", title: "The Series" }]),
      ),
    ).toEqual({ state: "none" });
  });

  test("a title the server already tracks is adding, even without a request", () => {
    expect(
      titleStanding(
        { id: 3, title: "Tracked", tracked: true },
        undefined,
        nothingReadable,
      ).state,
    ).toBe("adding");
  });
});

describe("the user's requests", () => {
  const requests = catalog({
    requests: [
      { id: 1, title: "Old", status: "tracking", requestedAt: 1, mine: true },
      { id: 2, title: "Theirs", status: "queued", requestedAt: 5, mine: false },
      { id: 3, title: "New", status: "checking", requestedAt: 3, mine: true },
    ],
  });

  test("only the user's own, newest first", () => {
    expect(myRequests(requests).map((entry) => entry.id)).toEqual([3, 1]);
  });

  test("the catalog is polled only while one of them is being checked", () => {
    expect(settling(requests)).toBe(true);
    expect(
      settling(
        catalog({
          requests: [
            {
              id: 1,
              title: "A",
              status: "tracking",
              requestedAt: 1,
              mine: true,
            },
            {
              id: 2,
              title: "B",
              status: "queued",
              requestedAt: 1,
              mine: false,
            },
          ],
        }),
      ),
    ).toBe(false);
  });
});

describe("requestProblem", () => {
  test("names the limit, a refusal and a busy server", () => {
    expect(requestProblem(new ManhwaHttpError(429))).toBe("limit");
    expect(requestProblem(new ManhwaHttpError(403))).toBe("refused");
    expect(requestProblem(new ManhwaHttpError(404))).toBe("refused");
    expect(requestProblem(new ManhwaUnavailableError(503, undefined))).toBe(
      "unavailable",
    );
    expect(requestProblem(new ManhwaHttpError(401))).toBe("failed");
    expect(requestProblem(new Error("x"))).toBe("failed");
  });
});

describe("nextPoll", () => {
  const on = { focused: true, stopped: false };
  test("polls only while moving, on screen, without an error and before it stops", () => {
    expect(nextPoll({ status: "success" }, true, on, 2000)).toBe(2000);
    expect(nextPoll({ status: "success" }, false, on, 2000)).toBe(false);
    // React Query keeps the last answer after an error, a 429 included.
    expect(nextPoll({ status: "error", data: {} }, true, on, 2000)).toBe(false);
    expect(
      nextPoll({ status: "success" }, true, { ...on, focused: false }, 2000),
    ).toBe(false);
    expect(
      nextPoll({ status: "success" }, true, { ...on, stopped: true }, 2000),
    ).toBe(false);
  });
});
