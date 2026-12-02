import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import i18next, { type TFunction } from "i18next";
import { PixelRatio } from "react-native";
import type { Chapter } from "@/features/manhwa/api/chapters";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import { makeApi } from "@/test-utils/jellyfinApi";
import en from "@/translations/en.json";
import type { CardModel } from "./cardModel";
import { chapterNumbers, timeLeft } from "./format";
import { fromJellyfin, unitFromJellyfin } from "./fromJellyfin";
import {
  fromManhwaResume,
  fromManhwaSeries,
  unitFromManhwaChapter,
} from "./fromManhwa";

// Real English, so the specs read the words a user sees.
let t: TFunction;
beforeAll(async () => {
  const instance = i18next.createInstance();
  await instance.init({
    lng: "en",
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  });
  t = instance.t;
});

beforeEach(() => {
  jest.spyOn(PixelRatio, "get").mockReturnValue(2);
});

afterEach(() => {
  jest.restoreAllMocks();
});

const api = makeApi();
const MINUTE = 600_000_000;

/** Everything a card draws, nothing about where it came from. */
const shape = (card: CardModel) => ({
  kind: card.kind,
  mediaKind: card.mediaKind,
  mediaLabel: card.mediaLabel,
  title: card.title,
  subtitle: card.subtitle,
  progress: card.progress,
  badges: card.badges,
});

describe("fromJellyfin", () => {
  const episode = {
    Id: "ep-4",
    Type: "Episode",
    Name: "The Undertow",
    SeriesName: "Saltwater Kings",
    SeriesId: "series-1",
    ParentIndexNumber: 2,
    IndexNumber: 4,
    RunTimeTicks: 48 * MINUTE,
    ImageTags: { Primary: "still" },
    SeriesPrimaryImageTag: "poster",
    ImageBlurHashes: { Primary: { still: "LKO2?U%2Tw=w" } },
    UserData: { Key: "k", PlaybackPositionTicks: 30 * MINUTE, Played: false },
  } satisfies BaseItemDto;

  test("an episode in progress says where you are and what's left", () => {
    const card = fromJellyfin(episode, { api, t });
    expect(card && shape(card)).toEqual({
      kind: "episode",
      mediaKind: "show",
      mediaLabel: "Show",
      title: "Saltwater Kings",
      subtitle: "S2 · E4 · The Undertow",
      progress: { fraction: 30 / 48, where: "S2 · E4", left: "18 min left" },
      badges: {
        newCount: 0,
        newLabel: undefined,
        downloaded: false,
        finished: false,
      },
    });
    expect(card?.accessibilityLabel).toBe(
      "Saltwater Kings, Show, Season 2, episode 4, The Undertow, 18 min left",
    );
    expect(card?.route).toEqual({
      pathname: "/items/page",
      params: { id: "ep-4" },
    });
  });

  test("an episode's landscape image is its own still, with its blurhash", () => {
    const card = fromJellyfin(episode, { api, t });
    expect(card?.wide).toMatchObject({
      aspect: 16 / 9,
      fit: "fill",
      blurhash: "LKO2?U%2Tw=w",
    });
    expect(card?.wide.uri).toContain("/Items/ep-4/Images/Primary");
    // The poster is the series', as upstream's poster chain says.
    expect(card?.poster.uri).toContain("/Items/series-1/Images/Primary");
    expect(card?.poster.aspect).toBe(2 / 3);
  });

  test("a film reads Movie and hours left; played reads Watched", () => {
    const film = {
      Id: "film-1",
      Type: "Movie",
      Name: "Low Tide",
      RunTimeTicks: 114 * MINUTE,
      UserData: {
        Key: "k",
        PlaybackPositionTicks: 42 * MINUTE,
        PlayedPercentage: 36.8,
      },
    } satisfies BaseItemDto;
    expect(fromJellyfin(film, { api, t })?.progress).toEqual({
      fraction: 0.368,
      where: "Movie",
      left: "1 h 12 min left",
    });
    const watched = fromJellyfin(
      { ...film, UserData: { Key: "k", Played: true } },
      { api, t },
    );
    expect(watched?.progress).toEqual({
      fraction: 1,
      where: "Movie",
      left: "Watched",
    });
    expect(watched?.badges.finished).toBe(true);
    // No image tags: no URL, and the card draws a placeholder.
    expect(watched?.poster.uri).toBeUndefined();
  });

  test("a series card carries the feed's new count and routes to the series", () => {
    const card = fromJellyfin(
      { Id: "series-1", Type: "Series", Name: "Saltwater Kings" },
      { api, t, newCount: 2, downloaded: true },
    );
    expect(card && shape(card)).toMatchObject({
      kind: "series",
      title: "Saltwater Kings",
      subtitle: undefined,
      progress: undefined,
      badges: { newCount: 2, newLabel: "2 new", downloaded: true },
    });
    expect(card?.route).toEqual({
      pathname: "/series/[id]",
      params: { id: "series-1" },
    });
    expect(card?.accessibilityLabel).toBe(
      "Saltwater Kings, Show, 2 new, Downloaded",
    );
  });

  test("an unstarted episode offered next says Next up", () => {
    const card = fromJellyfin(
      { ...episode, UserData: { Key: "k" } },
      { api, t, nextUp: true },
    );
    expect(card?.progress).toEqual({
      fraction: 0,
      where: "S2 · E4",
      left: "Next up",
    });
  });

  test("other item types are left out", () => {
    expect(fromJellyfin({ Id: "a", Type: "MusicAlbum" }, { api, t })).toBe(
      undefined,
    );
    expect(fromJellyfin({ Type: "Movie" }, { api, t })).toBe(undefined);
  });

  test("an episode row has its number, runtime and status", () => {
    const row = unitFromJellyfin(episode, { api, t });
    expect(row).toMatchObject({
      rowTitle: "4. The Undertow",
      detail: "48 min",
      status: "inProgress",
      statusLabel: "18 min left",
      accessibilityLabel:
        "Season 2, episode 4, The Undertow, 48 min, 18 min left",
    });
    expect(
      unitFromJellyfin(
        { ...episode, UserData: { Key: "k" } },
        { api, t, isNew: true },
      ),
    ).toMatchObject({
      status: "new",
      statusLabel: "New",
      badges: { newCount: 1, newLabel: "New" },
    });
    expect(
      unitFromJellyfin(
        { ...episode, UserData: { Key: "k", Played: true } },
        { api, t },
      ),
    ).toMatchObject({ status: "finished", statusLabel: "Watched" });
    expect(
      unitFromJellyfin({ ...episode, UserData: { Key: "k" } }, { api, t }),
    ).toMatchObject({ status: "unplayed", statusLabel: undefined });
  });
});

describe("fromManhwa", () => {
  const series: LibrarySeries = {
    id: "S1",
    title: "Tidebound",
    coverUrl: "https://media.example.com/manhwa-auth/v1/cover?series=S1",
    author: "Seo Ha-rin",
    status: "ONGOING",
    genres: ["Fantasy"],
    description: "",
    chapters: 54,
    read: 51,
    newChapters: [],
    lastReadAt: "2026-11-29T21:03:00Z",
    resume: { bookId: "B52", number: "52", page: 14, pages: 63 },
    progressUnavailable: false,
  };
  const headers = { "X-Manhwa-Session": "secret" };
  const admit = jest.fn((load: () => Promise<unknown>) => load());
  const options = () => ({ t, imageHeaders: () => headers, admit });

  test("a finished chapter with nothing after it reads as read", () => {
    const card = fromManhwaSeries(
      {
        ...series,
        resume: { bookId: "B52", number: "52", page: 63, pages: 63 },
      },
      options(),
    );
    expect(card.subtitle).toBe("Chapter 52 · Read");
    expect(card.progress?.fraction).toBe(1);
  });

  test("a series in progress reads its chapter and pages left", () => {
    const card = fromManhwaSeries(series, options());
    expect(shape(card)).toEqual({
      kind: "manhwa",
      mediaKind: "manhwa",
      mediaLabel: "Manhwa",
      title: "Tidebound",
      subtitle: "Chapter 52 · 49 pages left",
      progress: {
        fraction: 14 / 63,
        where: "Chapter 52",
        left: "49 pages left",
      },
      badges: {
        newCount: 0,
        newLabel: undefined,
        downloaded: false,
        finished: false,
      },
    });
    expect(card.route).toEqual({
      pathname: "/(auth)/(tabs)/(manhwa)/manhwa/series/[seriesId]",
      params: { seriesId: "S1" },
    });
  });

  test("new chapters lead the subtitle and the badge", () => {
    const card = fromManhwaSeries(
      { ...series, newChapters: ["53", "54"] },
      options(),
    );
    expect(card.subtitle).toBe("Chapters 53, 54");
    expect(card.badges).toMatchObject({ newCount: 2, newLabel: "2 new" });
    expect(card.accessibilityLabel).toBe(
      "Tidebound, Manhwa, 2 new, Chapters 53, 54",
    );
  });

  test("covers carry the session header and the budget; saved ones neither", () => {
    const card = fromManhwaSeries(series, options());
    expect(card.poster).toMatchObject({
      uri: series.coverUrl,
      headers,
      aspect: 2 / 3,
      fit: "fill",
      admit,
    });
    // A landscape box shows the cover inset on its blurred copy.
    expect(card.wide).toMatchObject({ aspect: 16 / 9, fit: "inset" });

    const saved = fromManhwaSeries(
      { ...series, coverUrl: "file:///store/S1/cover.jpg" },
      options(),
    );
    expect(saved.poster.headers).toBeUndefined();
    expect(saved.poster.admit).toBeUndefined();
  });

  test("a series read to the end is finished", () => {
    const card = fromManhwaSeries(
      { ...series, read: 54, resume: null },
      options(),
    );
    expect(card.progress).toEqual({ fraction: 1, left: "Read" });
    expect(card.badges.finished).toBe(true);
  });

  test("the resume target is a chapter card that opens the reader", () => {
    const card = fromManhwaResume(series, options());
    expect(card && shape(card)).toMatchObject({
      kind: "chapter",
      title: "Tidebound",
      subtitle: "Chapter 52",
      progress: { where: "Chapter 52", left: "49 pages left" },
    });
    expect(card?.route).toEqual({
      pathname: "/(auth)/manhwa-reader/[bookId]",
      params: { bookId: "B52", seriesId: "S1", page: "14" },
    });
    expect(fromManhwaResume({ ...series, resume: null }, options())).toBe(
      undefined,
    );
  });

  describe("chapter rows", () => {
    const chapter = (overrides: Partial<Chapter> = {}): Chapter => ({
      id: "B52",
      number: "52",
      numberSort: 52,
      pagesCount: 63,
      ...overrides,
    });

    test("in progress: pages left, opens at the page", () => {
      const row = unitFromManhwaChapter(
        chapter({ progress: { page: 14, completed: false } }),
        series,
        { ...options(), downloaded: true },
      );
      expect(row).toMatchObject({
        rowTitle: "Chapter 52",
        detail: "63 pages",
        status: "inProgress",
        statusLabel: "49 pages left",
        accessibilityLabel: "Chapter 52, 63 pages, 49 pages left, Downloaded",
      });
      expect(row.route).toMatchObject({ params: { page: "14" } });
    });

    test("read, new and unread", () => {
      expect(
        unitFromManhwaChapter(
          chapter({ progress: { page: 63, completed: true } }),
          series,
          options(),
        ),
      ).toMatchObject({ status: "finished", statusLabel: "Read" });
      expect(
        unitFromManhwaChapter(
          chapter({ number: "53" }),
          { ...series, newChapters: ["53"] },
          options(),
        ),
      ).toMatchObject({
        status: "new",
        statusLabel: "New",
        badges: { newCount: 1, newLabel: "New" },
      });
      const unread = unitFromManhwaChapter(chapter(), series, options());
      expect(unread).toMatchObject({
        status: "unplayed",
        statusLabel: undefined,
        progress: undefined,
      });
      expect(unread.route).toEqual({
        pathname: "/(auth)/manhwa-reader/[bookId]",
        params: { bookId: "B52", seriesId: "S1" },
      });
    });

    test("one page is singular", () => {
      expect(
        unitFromManhwaChapter(chapter({ pagesCount: 1 }), series, options())
          .detail,
      ).toBe("1 page");
    });
  });
});

describe("format", () => {
  test("time left in minutes and hours", () => {
    expect(timeLeft(t, 18)).toBe("18 min left");
    expect(timeLeft(t, 60)).toBe("1 h left");
    expect(timeLeft(t, 72)).toBe("1 h 12 min left");
  });

  test("chapter numbers", () => {
    expect(chapterNumbers(t, [])).toBeUndefined();
    expect(chapterNumbers(t, ["31"])).toBe("Chapter 31");
    expect(chapterNumbers(t, ["53", "54"])).toBe("Chapters 53, 54");
    expect(chapterNumbers(t, ["88", "89", "90"])).toBe("Chapters 88–90");
  });
});
