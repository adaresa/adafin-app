import type { Api } from "@jellyfin/sdk";
import { Limiter } from "@/features/manhwa/session/limiter";
import type { ManhwaTransport } from "@/features/manhwa/session/transport";
import type { ManhwaFeature } from "@/utils/capabilities/parse";
import {
  api2Source,
  coverUrl,
  parseLibrary2,
  parseSeriesChapters,
  parseTiles,
} from "./api2";

const JELLYFIN = "https://media.example.com/jellyfin";
const BASE = `${JELLYFIN}/adafin/v1/manhwa`;
/** The image URLs need only the server's address. */
const API = { basePath: JELLYFIN } as Api;
const FEATURE: ManhwaFeature = {
  api: 2,
  baseUrl: BASE,
  offline: true,
  maxConcurrentRequests: 4,
};

/** A transport that answers each URL from `answers`, recording the calls. */
const fakeSession = (answers: Record<string, unknown>) => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const session = {
    requestJson: jest.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      if (!(url in answers)) throw new Error(`unexpected ${url}`);
      return answers[url];
    }),
    request: jest.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return { status: 404 } as Response;
    }),
  } as unknown as ManhwaTransport;
  return { session, calls };
};

describe("parseLibrary2", () => {
  test("reads the plugin's library into the app's series, pages made 1-based", () => {
    const [series] = parseLibrary2(
      {
        series: [
          {
            id: "4f0c",
            title: "A Series",
            cover: { itemId: "9a1e", tag: "c2b5" },
            description: "About it",
            author: "A Writer",
            genres: ["Action", 3],
            chapters: 120,
            read: 41,
            addedAt: "2026-12-01T09:00:00Z",
            lastReadAt: "2026-12-03T21:14:05Z",
            new: ["120"],
            newAt: "2026-12-01T09:00:00Z",
            resume: { chapterId: "77d2", number: "42", page: 3, pages: 12 },
            futureField: true,
          },
        ],
      },
      API,
    );
    expect(series).toEqual({
      id: "4f0c",
      title: "A Series",
      coverUrl: `${JELLYFIN}/Items/9a1e/Images/Primary?fillWidth=600&quality=90&tag=c2b5`,
      author: "A Writer",
      status: "",
      genres: ["Action"],
      description: "About it",
      chapters: 120,
      read: 41,
      newChapters: ["120"],
      lastReadAt: "2026-12-03T21:14:05Z",
      addedAt: "2026-12-01T09:00:00Z",
      newAt: "2026-12-01T09:00:00Z",
      resume: { bookId: "77d2", number: "42", page: 4, pages: 12 },
      progressUnavailable: false,
    });
  });

  test("skips entries without an id or title, and leaves out what is absent", () => {
    const series = parseLibrary2(
      {
        series: [
          { id: "a" },
          { title: "No id" },
          "junk",
          { id: "b", title: "Bare", chapters: "many", lastReadAt: "never" },
        ],
      },
      API,
    );
    expect(series).toEqual([
      expect.objectContaining({
        id: "b",
        title: "Bare",
        coverUrl: undefined,
        chapters: 0,
        newChapters: [],
        resume: null,
      }),
    ]);
    expect(series[0]).not.toHaveProperty("lastReadAt");
    expect(parseLibrary2({ nope: 1 }, API)).toEqual([]);
  });

  test("a cover is a tagged Jellyfin Primary image, or none", () => {
    expect(coverUrl(API, { itemId: "a", tag: "t" })).toMatch(
      /^https:\/\/media\.example\.com\/jellyfin\/Items\/a\/Images\/Primary\?.*tag=t/,
    );
    expect(coverUrl(API, { itemId: "a" })).toBeUndefined();
    expect(coverUrl(API, { tag: "x" })).toBeUndefined();
    expect(coverUrl(API, "x")).toBeUndefined();
  });
});

describe("parseSeriesChapters", () => {
  test("maps read state and the 0-based saved page to the app's progress", () => {
    const chapters = parseSeriesChapters({
      id: "s",
      chapters: [
        {
          id: "c1",
          number: "1",
          title: "Chapter 1",
          pages: 12,
          version: "3f9a",
          read: true,
          page: 0,
          lastReadAt: "2026-12-01T10:00:00Z",
          addedAt: "2026-11-01T10:00:00Z",
        },
        {
          id: "c2",
          number: "2",
          read: false,
          page: 3,
          lastReadAt: "2026-12-02T10:00:00Z",
        },
        // Opened, still on its first page.
        {
          id: "c3",
          number: "2.5",
          page: 0,
          lastReadAt: "2026-12-03T10:00:00Z",
        },
        { id: "c4", number: "3", page: 0 },
      ],
    });
    expect(chapters).toEqual([
      {
        id: "c1",
        number: "1",
        numberSort: 1,
        pagesCount: 12,
        version: "3f9a",
        addedAt: "2026-11-01T10:00:00Z",
        progress: {
          page: 1,
          completed: true,
          readDate: "2026-12-01T10:00:00Z",
        },
      },
      {
        id: "c2",
        number: "2",
        numberSort: 2,
        pagesCount: 0,
        progress: {
          page: 4,
          completed: false,
          readDate: "2026-12-02T10:00:00Z",
        },
      },
      {
        id: "c3",
        number: "2.5",
        numberSort: 2.5,
        pagesCount: 0,
        progress: {
          page: 1,
          completed: false,
          readDate: "2026-12-03T10:00:00Z",
        },
      },
      { id: "c4", number: "3", numberSort: 3, pagesCount: 0 },
    ]);
  });

  test("an unnumbered chapter shows its title and keeps the server's order, last", () => {
    const chapters = parseSeriesChapters({
      chapters: [
        { id: "a", number: "1" },
        { id: "b", title: "Extra" },
        { id: "c", title: "Afterword" },
        { title: "No id" },
      ],
    });
    expect(chapters.map((chapter) => chapter.number)).toEqual([
      "1",
      "Extra",
      "Afterword",
    ]);
    const [, extra, afterword] = chapters;
    expect(extra.numberSort).toBeGreaterThan(1);
    expect(afterword.numberSort).toBeGreaterThan(extra.numberSort);
  });
});

describe("parseTiles", () => {
  test("one strip image per tile, keeping its index, page and the chapter's version", () => {
    const tiles = parseTiles({
      id: "c1",
      version: "3f9a",
      pages: 2,
      tiles: [
        { page: 0, width: 720, height: 1500 },
        { page: 0, width: 720, height: 1499 },
        { page: 1, width: 720, height: 900 },
      ],
    });
    expect(tiles).toEqual([
      {
        number: 1,
        page: 1,
        version: "3f9a",
        fileName: "",
        mediaType: "image/jpeg",
        width: 720,
        height: 1500,
      },
      {
        number: 2,
        page: 1,
        version: "3f9a",
        fileName: "",
        mediaType: "image/jpeg",
        width: 720,
        height: 1499,
      },
      {
        number: 3,
        page: 2,
        version: "3f9a",
        fileName: "",
        mediaType: "image/jpeg",
        width: 720,
        height: 900,
      },
    ]);
  });

  test("a broken tile is left out and the others keep their URLs' indices", () => {
    const tiles = parseTiles({
      version: "v",
      tiles: [
        { page: 0, width: 720, height: 1500 },
        { page: -1, width: 720, height: 1500 },
        { page: 1, width: 0, height: 900 },
        { page: 1, width: 720, height: 900 },
      ],
    });
    expect(tiles.map((tile) => [tile.number, tile.page])).toEqual([
      [1, 1],
      [4, 2],
    ]);
    expect(parseTiles({ tiles: "x" })).toEqual([]);
    expect(parseTiles([])).toEqual([]);
  });
});

describe("api2Source", () => {
  const source = api2Source(FEATURE, API);

  test("reads the library, a series and a chapter's tiles from the plugin's routes", async () => {
    const { session, calls } = fakeSession({
      [`${BASE}/library`]: { series: [{ id: "s", title: "S" }] },
      [`${BASE}/series/s%2F1`]: { chapters: [{ id: "c", number: "1" }] },
      [`${BASE}/chapters/c/pages`]: {
        version: "v",
        tiles: [{ page: 0, width: 720, height: 900 }],
      },
    });
    const signal = new AbortController().signal;

    expect(await source.fetchLibrary(session, signal)).toHaveLength(1);
    expect(await source.fetchChapters(session, "s/1", signal)).toEqual([
      expect.objectContaining({ id: "c", number: "1" }),
    ]);
    expect(await source.fetchPages(session, "c", signal)).toEqual([
      expect.objectContaining({ number: 1, page: 1, version: "v" }),
    ]);
    expect(calls.map((call) => call.init?.signal)).toEqual([
      signal,
      signal,
      signal,
    ]);
  });

  test("the session is ready only for a profile whose library lists a series", async () => {
    const open = (series: unknown[]) => {
      jest
        .spyOn(globalThis, "fetch")
        .mockResolvedValue(
          new Response(JSON.stringify({ series }), { status: 200 }),
        );
      return source.openSession({
        authorization: () => 'MediaBrowser Token="t"',
        limiter: new Limiter(2),
        gatewayHeaders: () => undefined,
        onAccess: () => {},
      });
    };
    await expect(open([{ id: "s", title: "S" }]).exchange()).resolves.toEqual({
      state: "ready",
    });
    await expect(open([]).exchange()).resolves.toEqual({
      state: "not_enabled",
    });
  });

  test("a tile's URL is its 0-based index with the chapter's version", () => {
    const tile = {
      number: 3,
      page: 2,
      version: "3f 9a",
      fileName: "",
      mediaType: "image/jpeg",
    };
    expect(source.pageUrl("c1", tile)).toBe(
      `${BASE}/chapters/c1/tiles/2?v=3f%209a`,
    );
    expect(source.pageUrl("c1", { ...tile, version: undefined })).toBe(
      `${BASE}/chapters/c1/tiles/2`,
    );
    expect(source.pagesUrl("c1")).toBe(`${BASE}/chapters/c1/pages`);
  });

  test("a failed tile is checked with GET, which the plugin answers", async () => {
    const { session } = fakeSession({});
    const url = `${BASE}/chapters/c1/tiles/0?v=old`;
    await expect(source.probe(session, url)).resolves.toEqual({
      kind: "chapter_changed",
    });
    expect(session.request).toHaveBeenCalledWith(url, { method: "GET" });
  });

  test("a chapter the server cannot read is unreadable, not changed", async () => {
    const session = {
      request: jest.fn(async () => ({ status: 422 }) as Response),
    } as unknown as ManhwaTransport;
    await expect(source.probe(session, "u")).resolves.toEqual({
      kind: "unreadable",
    });
  });
});
