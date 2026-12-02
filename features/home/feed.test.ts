import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import {
  buildClientFeed,
  type HomeEntry,
  mergeContinue,
  mergeNewForYou,
  mergeRecentlyAdded,
  pickHero,
  seriesActivity,
  type VideoSources,
} from "./feed";
import { parseServerFeed } from "./serverFeed";

const NOW = Date.parse("2026-12-01T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const at = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();

const episode = (
  id: string,
  seriesId: string,
  extra: Partial<BaseItemDto> = {},
): BaseItemDto => ({
  Id: id,
  Type: "Episode",
  Name: `Episode ${id}`,
  SeriesId: seriesId,
  SeriesName: `Show ${seriesId}`,
  ParentIndexNumber: 1,
  IndexNumber: 1,
  ...extra,
});

const movie = (id: string, extra: Partial<BaseItemDto> = {}): BaseItemDto => ({
  Id: id,
  Type: "Movie",
  Name: `Movie ${id}`,
  ...extra,
});

const played = (daysAgo: number) => ({
  UserData: { Key: "k", LastPlayedDate: at(daysAgo) },
});

const series = (
  id: string,
  extra: Partial<LibrarySeries> = {},
): LibrarySeries => ({
  id,
  title: `Manhwa ${id}`,
  author: "",
  status: "",
  genres: [],
  description: "",
  chapters: 60,
  read: 51,
  newChapters: [],
  resume: { bookId: `book-${id}`, number: "52", page: 14, pages: 63 },
  progressUnavailable: false,
  ...extra,
});

const video = (parts: Partial<VideoSources> = {}): VideoSources => ({
  resume: [],
  nextUp: [],
  recentlyPlayed: [],
  latestEpisodes: [],
  latest: [],
  favoriteSeriesIds: new Set(),
  ...parts,
});

const keys = (entries: HomeEntry[]) => entries.map((entry) => entry.key);

describe("seriesActivity", () => {
  test("is the newest play of any episode, in progress or watched", () => {
    const activity = seriesActivity(
      [episode("e3", "s1", played(1))],
      [episode("e2", "s1", played(4)), episode("x1", "s2", played(2))],
    );
    expect(activity.get("s1")).toBe(Date.parse(at(1)));
    expect(activity.get("s2")).toBe(Date.parse(at(2)));
  });

  test("a film or an episode never played adds nothing", () => {
    const activity = seriesActivity(
      [movie("m1", played(1)), episode("e1", "s1")],
      [],
    );
    expect(activity.size).toBe(0);
  });
});

describe("mergeContinue", () => {
  test("mixes episodes, films and chapters, newest activity first", () => {
    const entries = mergeContinue(
      {
        resume: [episode("e4", "s1", played(2)), movie("m1", played(5))],
        nextUp: [],
        recentlyPlayed: [],
      },
      {
        series: [
          series("tidebound", { lastReadAt: at(1) }),
          series("lantern", { lastReadAt: at(3) }),
        ],
      },
    );
    expect(keys(entries)).toEqual([
      "manhwa:book-tidebound",
      "jellyfin:e4",
      "manhwa:book-lantern",
      "jellyfin:m1",
    ]);
  });

  test("orders a next up by when its show was last watched", () => {
    // The next episode has no play of its own: it sits where the finished
    // one would, as Apple TV's Up Next does.
    const entries = mergeContinue(
      {
        resume: [movie("m1", played(3))],
        nextUp: [episode("e5", "s1")],
        recentlyPlayed: [episode("e4", "s1", played(1))],
      },
      undefined,
    );
    expect(keys(entries)).toEqual(["jellyfin:e5", "jellyfin:m1"]);
    expect(entries[0]).toMatchObject({ nextUp: true });
  });

  test("a next up with no known activity keeps Jellyfin's order, after the dated ones", () => {
    const entries = mergeContinue(
      {
        resume: [movie("m1", played(30))],
        nextUp: [episode("a", "s1"), episode("b", "s2")],
        recentlyPlayed: [],
      },
      undefined,
    );
    expect(keys(entries)).toEqual(["jellyfin:m1", "jellyfin:a", "jellyfin:b"]);
  });

  test("one card per show: the episode in progress wins over the next up", () => {
    const entries = mergeContinue(
      {
        resume: [episode("e4", "s1", played(1))],
        nextUp: [episode("e5", "s1")],
        recentlyPlayed: [episode("e3", "s1", played(1))],
      },
      undefined,
    );
    expect(keys(entries)).toEqual(["jellyfin:e4"]);
  });

  test("leaves out manhwa never read and series read to the end", () => {
    const entries = mergeContinue(
      { resume: [], nextUp: [], recentlyPlayed: [] },
      {
        series: [
          series("unread", { lastReadAt: undefined }),
          series("done", { lastReadAt: at(1), chapters: 40, read: 40 }),
          series("noresume", { lastReadAt: at(1), resume: null }),
          // Read to the end, but with new chapters: there is more to read.
          series("more", {
            lastReadAt: at(2),
            chapters: 42,
            read: 40,
            newChapters: ["41", "42"],
          }),
        ],
      },
    );
    expect(keys(entries)).toEqual(["manhwa:book-more"]);
  });

  test("stops at the limit", () => {
    const resume = Array.from({ length: 30 }, (_, i) =>
      movie(`m${i}`, played(i)),
    );
    expect(
      mergeContinue({ resume, nextUp: [], recentlyPlayed: [] }, undefined, 20),
    ).toHaveLength(20);
  });
});

describe("mergeNewForYou", () => {
  test("a next up that arrived after you last watched the show is new", () => {
    const entries = mergeNewForYou(
      video({
        nextUp: [episode("e5", "s1", { DateCreated: at(1) })],
        recentlyPlayed: [episode("e4", "s1", played(3))],
      }),
      undefined,
      NOW,
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      key: "jellyfin:new:s1",
      newCount: 1,
      started: true,
    });
    expect(entries[0].source === "jellyfin" && entries[0].play?.Id).toBe("e5");
  });

  test("a next up that was already there when you last watched is not new", () => {
    // Binge-watching an old season: the next episode is not news.
    const entries = mergeNewForYou(
      video({
        nextUp: [episode("e6", "s1", { DateCreated: at(10) })],
        recentlyPlayed: [episode("e5", "s1", played(1))],
      }),
      undefined,
      NOW,
    );
    expect(entries).toEqual([]);
  });

  test("nothing older than the window is new, even with no known last watch", () => {
    const entries = mergeNewForYou(
      video({ nextUp: [episode("e1", "s1", { DateCreated: at(45) })] }),
      undefined,
      NOW,
    );
    expect(entries).toEqual([]);
  });

  test("Latest's group of new episodes brings its count and resumes the one in progress", () => {
    const entries = mergeNewForYou(
      video({
        resume: [episode("e4", "s1", played(4))],
        latestEpisodes: [
          {
            Id: "s1",
            Type: "Series",
            Name: "Show s1",
            ChildCount: 3,
            DateCreated: at(1),
          },
        ],
      }),
      undefined,
      NOW,
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ newCount: 3, started: true });
    expect(entries[0].source === "jellyfin" && entries[0].play?.Id).toBe("e4");
  });

  test("loose new episodes of one show add up to its count", () => {
    const entries = mergeNewForYou(
      video({
        nextUp: [episode("e5", "s1", { DateCreated: at(3) })],
        recentlyPlayed: [episode("e4", "s1", played(4))],
        latestEpisodes: [
          episode("e7", "s1", { DateCreated: at(1) }),
          episode("e6", "s1", { DateCreated: at(2) }),
          episode("e5", "s1", { DateCreated: at(3) }),
        ],
      }),
      undefined,
      NOW,
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      newCount: 3,
      newAt: Date.parse(at(1)),
    });
    // The card and the play button stay on the next episode, not the newest.
    expect(entries[0].source === "jellyfin" && entries[0].item.Id).toBe("e5");
    expect(entries[0].source === "jellyfin" && entries[0].play?.Id).toBe("e5");
  });

  test("new episodes of a show nobody follows are left to Recently added", () => {
    const entries = mergeNewForYou(
      video({
        latestEpisodes: [episode("x1", "stranger", { DateCreated: at(1) })],
      }),
      undefined,
      NOW,
    );
    expect(entries).toEqual([]);
  });

  test("a favourite show counts as followed, but is not started", () => {
    const entries = mergeNewForYou(
      video({
        latestEpisodes: [episode("f1", "fav", { DateCreated: at(2) })],
        favoriteSeriesIds: new Set(["fav"]),
      }),
      undefined,
      NOW,
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ newCount: 1, started: false });
  });

  test("one card per show, the larger count kept", () => {
    const entries = mergeNewForYou(
      video({
        nextUp: [episode("e5", "s1", { DateCreated: at(1) })],
        latestEpisodes: [
          { Id: "s1", Type: "Series", ChildCount: 2, DateCreated: at(1) },
        ],
        recentlyPlayed: [episode("e4", "s1", played(5))],
      }),
      undefined,
      NOW,
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ newCount: 2 });
    // The card stays the next episode, not the group.
    expect(entries[0].source === "jellyfin" && entries[0].item.Id).toBe("e5");
  });

  test("mixes in manhwa with new chapters, the titles you were into most recently first", () => {
    const entries = mergeNewForYou(
      video({
        nextUp: [episode("e5", "s1", { DateCreated: at(1) })],
        recentlyPlayed: [episode("e4", "s1", played(3))],
      }),
      {
        series: [
          series("tidebound", { lastReadAt: at(1), newChapters: ["53", "54"] }),
          series("ivory", { lastReadAt: at(6), newChapters: ["88"] }),
          series("quiet", { lastReadAt: at(0.5) }),
        ],
      },
      NOW,
    );
    expect(keys(entries)).toEqual([
      "manhwa:new:tidebound",
      "jellyfin:new:s1",
      "manhwa:new:ivory",
    ]);
    expect(entries[0]).toMatchObject({ newCount: 2, started: true });
  });
});

describe("mergeRecentlyAdded", () => {
  test("newest first, only what the cards draw, without New for you's titles", () => {
    const entries = mergeRecentlyAdded(
      [
        movie("m1", { DateCreated: at(5) }),
        { Id: "album", Type: "MusicAlbum", DateCreated: at(0) },
        episode("e1", "followed", { DateCreated: at(1) }),
        { Id: "s9", Type: "Series", DateCreated: at(2) },
      ],
      new Set(["jellyfin:followed"]),
    );
    expect(keys(entries)).toEqual(["jellyfin:recent:s9", "jellyfin:recent:m1"]);
  });

  test("one card per show when two of its episodes arrived alone", () => {
    const entries = mergeRecentlyAdded(
      [
        episode("e1", "s1", { DateCreated: at(1) }),
        episode("e2", "s1", { DateCreated: at(2) }),
      ],
      new Set(),
    );
    expect(keys(entries)).toEqual(["jellyfin:recent:e1"]);
  });
});

describe("pickHero", () => {
  const newEntry = (
    key: string,
    titleKey: string,
    started: boolean,
  ): HomeEntry => ({
    source: "manhwa",
    key,
    titleKey,
    series: series(key),
    started,
    newCount: 1,
  });
  const continueEntry = (key: string, titleKey: string): HomeEntry => ({
    source: "jellyfin",
    key,
    titleKey,
    item: movie(key),
    play: movie(key),
  });

  test("the newest thing in a title you follow first, then Continue fills the pages", () => {
    const hero = pickHero(
      [newEntry("n1", "t1", true), newEntry("n2", "t2", false)],
      [
        continueEntry("c1", "t3"),
        continueEntry("c2", "t1"),
        continueEntry("c3", "t4"),
      ],
      3,
    );
    expect(hero.map((page) => [page.entry.key, page.reason])).toEqual([
      ["n1", "new"],
      ["c1", "continue"],
      // c2 is t1 again: the hero shows a title once.
      ["c3", "continue"],
    ]);
  });

  test("nothing new: the most recent Continue items", () => {
    const hero = pickHero(
      [],
      [continueEntry("c1", "t1"), continueEntry("c2", "t2")],
    );
    expect(hero.map((page) => page.reason)).toEqual(["continue", "continue"]);
  });

  test("nothing at all: no hero", () => {
    expect(pickHero([], [])).toEqual([]);
  });
});

describe("buildClientFeed", () => {
  test("plain Jellyfin, no manhwa: video rows only", () => {
    const feed = buildClientFeed(
      video({
        resume: [episode("e4", "s1", played(1))],
        latest: [movie("m9", { DateCreated: at(1) })],
      }),
      undefined,
      NOW,
    );
    expect(keys(feed.continue)).toEqual(["jellyfin:e4"]);
    expect(feed.newForYou).toEqual([]);
    expect(keys(feed.recentlyAdded)).toEqual(["jellyfin:recent:m9"]);
    expect(feed.hero.map((page) => page.entry.key)).toEqual(["jellyfin:e4"]);
  });

  test("a new chapter of a series you read heads the hero", () => {
    const feed = buildClientFeed(
      video({ resume: [episode("e4", "s1", played(0.1))] }),
      {
        series: [
          series("tidebound", { lastReadAt: at(2), newChapters: ["53"] }),
        ],
      },
      NOW,
    );
    expect(feed.hero.map((page) => [page.entry.key, page.reason])).toEqual([
      ["manhwa:new:tidebound", "new"],
      ["jellyfin:e4", "continue"],
    ]);
  });
});

describe("parseServerFeed (S1 draft)", () => {
  const URL = "https://media.example.com/adafin/v1/home/continue";

  test("reads both kinds in the server's order", () => {
    const entries = parseServerFeed(
      {
        entries: [
          {
            kind: "manhwa",
            series: {
              id: "tidebound",
              title: "Tidebound",
              cover: "/manhwa/api/v1/series/tidebound/thumbnail",
              lastReadAt: at(1),
              resume: { bookId: "b52", number: "52", page: 14, pages: 63 },
            },
            activityAt: at(1),
          },
          {
            kind: "jellyfin",
            item: episode("e4", "s1", played(2)),
            activityAt: at(2),
          },
        ],
      },
      URL,
      "continue",
    );
    expect(keys(entries)).toEqual([
      "manhwa:continue:tidebound",
      "jellyfin:continue:e4",
    ]);
    const [first, second] = entries;
    expect(first.source === "manhwa" && first.series.coverUrl).toBe(
      "https://media.example.com/manhwa/api/v1/series/tidebound/thumbnail",
    );
    // In Continue, the item is what plays.
    expect(second.source === "jellyfin" && second.play?.Id).toBe("e4");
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
      URL,
      "new",
    );
    expect(keys(entries)).toEqual(["jellyfin:new:m1"]);
    expect(entries[0]).toMatchObject({ newCount: 2 });
    // A new title without a play target opens its page from the hero.
    expect(entries[0].source === "jellyfin" && entries[0].play).toBeUndefined();
  });

  test("a body that is not a feed is an empty row", () => {
    expect(parseServerFeed("<html>", URL, "new")).toEqual([]);
    expect(parseServerFeed({ entries: "x" }, URL, "new")).toEqual([]);
  });
});
