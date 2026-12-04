import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { HomeFeature } from "@/utils/capabilities/parse";
import type { HomeEntry } from "./feed";
import {
  excludeLibrariesParam,
  fetchServerFeed,
  parseServerFeed,
  serverFeedRoutes,
} from "./serverFeed";

const JELLYFIN = "https://media.example.com/jellyfin";
const API = { basePath: JELLYFIN } as Api;
const FEATURE: HomeFeature = {
  api: 1,
  continueUrl: `${JELLYFIN}/adafin/v1/home/continue`,
  newUrl: `${JELLYFIN}/adafin/v1/home/new`,
};

const episode = (id: string, seriesId: string): BaseItemDto => ({
  Id: id,
  Type: "Episode",
  Name: `Episode ${id}`,
  SeriesId: seriesId,
});
const movie = (id: string): BaseItemDto => ({
  Id: id,
  Type: "Movie",
  Name: `Movie ${id}`,
});

const keys = (entries: HomeEntry[]) => entries.map((entry) => entry.key);

/** A manhwa entry as the plugin sends it: api 2's series. */
const manhwaEntry = {
  kind: "manhwa",
  series: {
    id: "9a1e",
    title: "Tidebound",
    cover: { itemId: "9a1e", tag: "c2b5" },
    chapters: 60,
    read: 51,
    new: ["c60"],
    lastReadAt: "2026-12-03T20:00:00.000Z",
    resume: { chapterId: "c52", number: "52", page: 13, pages: 63 },
  },
  activityAt: "2026-12-03T20:00:00.000Z",
};

describe("parseServerFeed", () => {
  test("reads both kinds in the server's order", () => {
    const entries = parseServerFeed(
      {
        entries: [
          manhwaEntry,
          {
            kind: "jellyfin",
            item: episode("e4", "s1"),
            nextUp: true,
            activityAt: "2026-12-02T21:14:05.000Z",
          },
        ],
      },
      API,
      "continue",
    );
    expect(keys(entries)).toEqual([
      "manhwa:continue:9a1e",
      "jellyfin:continue:e4",
    ]);
    const [first, second] = entries;
    expect(first).toMatchObject({
      titleKey: "manhwa:9a1e",
      activityAt: Date.parse("2026-12-03T20:00:00.000Z"),
      newCount: 1,
      started: true,
      series: {
        coverUrl: expect.stringContaining(
          `${JELLYFIN}/Items/9a1e/Images/Primary`,
        ),
        // 0-based on the wire, 1-based in the app.
        resume: { bookId: "c52", page: 14 },
      },
    });
    // An episode is its show's title; in Continue the card is what plays.
    expect(second).toMatchObject({
      titleKey: "jellyfin:s1",
      nextUp: true,
      started: true,
    });
    expect(second.source === "jellyfin" && second.play?.Id).toBe("e4");
  });

  test("New for you keeps the server's play target and counts", () => {
    const [entry] = parseServerFeed(
      {
        entries: [
          {
            kind: "jellyfin",
            item: episode("e9", "s1"),
            play: episode("e7", "s1"),
            activityAt: "2026-12-01T10:00:00.000Z",
            newCount: 2,
            newAt: "2026-12-03T08:00:00.000Z",
          },
        ],
      },
      API,
      "new",
    );
    expect(entry).toMatchObject({
      key: "jellyfin:new:e9",
      newCount: 2,
      newAt: Date.parse("2026-12-03T08:00:00.000Z"),
      started: true,
    });
    expect(entry.source === "jellyfin" && entry.play?.Id).toBe("e7");
  });

  test("skips what it cannot read and repeats", () => {
    const entries = parseServerFeed(
      {
        entries: [
          { kind: "jellyfin", item: { Name: "no id" } },
          { kind: "manhwa", series: { id: "x" } },
          { kind: "podcast", item: { Id: "p" } },
          "nonsense",
          { kind: "jellyfin", item: movie("m1"), newCount: 2 },
          { kind: "jellyfin", item: movie("m1") },
        ],
      },
      API,
      "new",
    );
    expect(keys(entries)).toEqual(["jellyfin:new:m1"]);
    expect(entries[0]).toMatchObject({ newCount: 2, started: false });
    // A new title without a play target opens its page from the hero.
    expect(entries[0].source === "jellyfin" && entries[0].play).toBeUndefined();
  });

  test("a body that is not a feed is an empty row", () => {
    expect(parseServerFeed("<html>", API, "new")).toEqual([]);
    expect(parseServerFeed({ entries: "x" }, API, "new")).toEqual([]);
  });
});

describe("serverFeedRoutes: the server's feeds or the device's merge", () => {
  test("the server's feeds when the document offers them on this server", () => {
    expect(serverFeedRoutes(FEATURE, JELLYFIN, false)).toEqual({
      continuePath: "/adafin/v1/home/continue",
      newPath: "/adafin/v1/home/new",
    });
    expect(serverFeedRoutes(FEATURE, `${JELLYFIN}/`, false)).toEqual({
      continuePath: "/adafin/v1/home/continue",
      newPath: "/adafin/v1/home/new",
    });
  });

  test.each([
    ["no Home feature (plain Jellyfin)", undefined, JELLYFIN, false],
    ["not signed in", FEATURE, undefined, false],
    ["the feed failed this session", FEATURE, JELLYFIN, true],
    [
      "feeds on another server",
      FEATURE,
      "https://other.example.com/jellyfin",
      false,
    ],
  ] as const)(
    "the device's merge with %s",
    (_, feature, basePath, fellBack) => {
      expect(serverFeedRoutes(feature, basePath, fellBack)).toBeUndefined();
    },
  );
});

describe("excludeLibrariesParam", () => {
  test("the hidden libraries' ids, comma separated", () => {
    expect(
      excludeLibrariesParam([
        "f137a2dd21bbc1b99aa5c0f6bf02a805",
        "f137a2dd-21bb-c1b9-9aa5-c0f6bf02a806",
      ]),
    ).toBe(
      "f137a2dd21bbc1b99aa5c0f6bf02a805,f137a2dd-21bb-c1b9-9aa5-c0f6bf02a806",
    );
  });

  test("leaves out what the server would refuse the whole request for", () => {
    expect(excludeLibrariesParam([])).toBeUndefined();
    expect(excludeLibrariesParam(["not-an-id"])).toBeUndefined();
    expect(
      excludeLibrariesParam([
        "00000000-0000-0000-0000-000000000000",
        "0".repeat(32),
      ]),
    ).toBeUndefined();
    const many = Array.from(
      { length: 120 },
      (_, index) => `${index.toString(16).padStart(2, "0")}${"0".repeat(30)}`,
    );
    expect(excludeLibrariesParam(many)?.split(",")).toHaveLength(100);
  });
});

describe("fetchServerFeed", () => {
  test("asks both feeds with the same excludeLibraries, and reads them", async () => {
    const answers: Record<string, unknown> = {
      "/adafin/v1/home/continue": {
        entries: [{ kind: "jellyfin", item: movie("m1") }],
      },
      "/adafin/v1/home/new": { entries: [manhwaEntry] },
    };
    const pluginGet = jest.fn(async (path: string) => ({
      data: answers[path],
    }));
    const api = { basePath: JELLYFIN, pluginGet } as unknown as Api;
    const routes = serverFeedRoutes(FEATURE, JELLYFIN, false)!;

    const rows = await fetchServerFeed(api, routes, "lib1,lib2");

    expect(keys(rows.continue)).toEqual(["jellyfin:continue:m1"]);
    expect(keys(rows.newForYou)).toEqual(["manhwa:new:9a1e"]);
    expect(new Set(pluginGet.mock.calls.map(([path]) => path))).toEqual(
      new Set(["/adafin/v1/home/continue", "/adafin/v1/home/new"]),
    );
    for (const [, config] of pluginGet.mock.calls as unknown as [
      string,
      { params?: unknown },
    ][]) {
      expect(config.params).toEqual({ excludeLibraries: "lib1,lib2" });
    }
  });
});
