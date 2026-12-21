import type { ManhwaTransport } from "@/features/manhwa/session/transport";
import {
  fetchCatalog,
  parseCatalog,
  parseGenres,
  parseListing,
  requestsBaseUrl,
  requestUrls,
  sendRequest,
} from "./api";

const SERVER = "https://media.example.com/jellyfin";

describe("requestsBaseUrl", () => {
  test("is the feature's base on the signed-in server", () => {
    expect(
      requestsBaseUrl(
        { api: 1, baseUrl: "https://media.example.com/manhwa-requests/v1/" },
        SERVER,
      ),
    ).toBe("https://media.example.com/manhwa-requests/v1");
  });

  // Every call carries the Jellyfin token: a document pointing elsewhere must
  // not get it.
  test("is nothing on another origin, scheme or port", () => {
    for (const baseUrl of [
      "https://elsewhere.example.com/manhwa-requests/v1",
      "http://media.example.com/manhwa-requests/v1",
      "https://media.example.com:8443/manhwa-requests/v1",
    ]) {
      expect(requestsBaseUrl({ api: 1, baseUrl }, SERVER)).toBeUndefined();
    }
    expect(requestsBaseUrl(undefined, SERVER)).toBeUndefined();
    expect(
      requestsBaseUrl({ api: 1, baseUrl: "https://media.example.com/x" }, ""),
    ).toBeUndefined();
  });
});

describe("parsing", () => {
  test("a listing keeps titles with an id and a title, and only their states", () => {
    const listing = parseListing({
      items: [
        {
          id: 4,
          title: "A Series",
          source: "extra-a",
          sources: ["extra-a"],
          sourceId: "123",
          genres: ["Romance", 3],
          author: "A Writer",
          status: "UNKNOWN",
          inLibrary: true,
          chapters: 12,
        },
        { id: "5", title: "Bad id" },
        { id: 6 },
      ],
      more: true,
      loading: true,
      pending: ["extra-a"],
      sources: [
        { name: "extra-b", state: "done", count: 1 },
        { name: "extra-a", state: "loading", count: 0 },
        { name: "extra-c", state: "paused" },
      ],
    });
    expect(listing).toEqual({
      items: [
        {
          id: 4,
          title: "A Series",
          description: "",
          genres: ["Romance"],
          author: "A Writer",
          status: "",
          chapters: 12,
          tracked: true,
        },
      ],
      more: true,
      loading: true,
      unavailable: false,
      sources: ["done", "loading"],
    });
    expect(JSON.stringify(listing)).not.toContain("extra-a");
    expect(JSON.stringify(listing)).not.toContain("extra-b");
  });

  test("genres keep the named ones, with a cover when it is a title's id", () => {
    expect(
      parseGenres({
        genres: [
          { name: "Romance", count: 80, cover: 4 },
          { name: "Drama", count: 60, cover: "5" },
          { count: 3 },
          "Action",
        ],
        loading: true,
      }),
    ).toEqual({
      genres: [
        { name: "Romance", count: 80, cover: 4 },
        { name: "Drama", count: 60, cover: undefined },
      ],
      loading: true,
    });
    expect(parseGenres("nonsense")).toEqual({ genres: [], loading: false });
  });

  test("a catalog keeps known request states and group editions", () => {
    expect(
      parseCatalog({
        sources: { "1": "extra-a" },
        library: [{ id: 9, title: "Group", editionIds: [9, 10, "x"] }],
        requests: [
          { id: 9, title: "Group", status: "tracking", mine: true },
          { id: 11, title: "Odd", status: "paused", mine: true },
        ],
      }),
    ).toEqual({
      library: [{ id: 9, title: "Group", editionIds: [9, 10] }],
      requests: [
        {
          id: 9,
          title: "Group",
          status: "tracking",
          requestedAt: 0,
          mine: true,
        },
      ],
    });
    expect(parseCatalog("nonsense")).toEqual({ library: [], requests: [] });
  });
});

describe("calls", () => {
  const session = (answer: unknown) => {
    const requestJson = jest.fn(async () => answer);
    return {
      session: { requestJson } as unknown as ManhwaTransport,
      requestJson,
    };
  };
  const base = "https://media.example.com/manhwa-requests/v1";

  test("a browse row asks for one genre only when given it, encoded", () => {
    expect(requestUrls(base).browse("latest")).toBe(
      `${base}/browse?mode=latest&page=1`,
    );
    expect(requestUrls(base).browse("popular", "Slice & Life")).toBe(
      `${base}/browse?mode=popular&page=1&genre=Slice%20%26%20Life`,
    );
  });

  test("search asks every source, encoded", () => {
    expect(requestUrls(base).search("a & b")).toBe(
      `${base}/search?source=all&q=a%20%26%20b&page=1`,
    );
  });

  test("a request posts the title's id as JSON", async () => {
    const { session: transport, requestJson } = session({
      id: 4,
      title: "A Series",
      status: "queued",
      mine: true,
      requestedAt: 100,
    });
    await expect(sendRequest(transport, base, 4)).resolves.toMatchObject({
      status: "queued",
    });
    expect(requestJson).toHaveBeenCalledWith(`${base}/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mangaId: 4 }),
    });
  });

  test("the catalog is read from its route", async () => {
    const { session: transport, requestJson } = session({ requests: [] });
    await fetchCatalog(transport, base);
    expect(requestJson).toHaveBeenCalledWith(`${base}/catalog`, {
      signal: undefined,
    });
  });
});
