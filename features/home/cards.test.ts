import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import i18next, { type TFunction } from "i18next";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import { makeApi } from "@/test-utils/jellyfinApi";
import en from "@/translations/en.json";
import {
  continueCard,
  type HomeCardContext,
  heroModel,
  newCard,
} from "./cards";
import type { HomeEntry } from "./feed";

let context: HomeCardContext;
beforeAll(async () => {
  const instance = i18next.createInstance();
  await instance.init({
    lng: "en",
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  });
  const t: TFunction = instance.t;
  context = {
    t,
    api: makeApi(),
    manhwa: {},
    downloadedItems: new Set(["e4"]),
    downloadedBooks: new Set(),
    downloadedSeries: new Set(),
  };
});

const MINUTE = 600_000_000;
const episode = (id: string, index: number, position = 0): BaseItemDto => ({
  Id: id,
  Type: "Episode",
  Name: `Episode ${index}`,
  SeriesId: "s1",
  SeriesName: "Saltwater Kings",
  ParentIndexNumber: 2,
  IndexNumber: index,
  RunTimeTicks: 48 * MINUTE,
  UserData: { Key: id, PlaybackPositionTicks: position },
});

const tidebound: LibrarySeries = {
  id: "tidebound",
  title: "Tidebound",
  author: "",
  status: "",
  genres: [],
  description: "",
  chapters: 54,
  read: 51,
  newChapters: ["53", "54"],
  lastReadAt: "2026-11-30T10:00:00Z",
  resume: { bookId: "b52", number: "52", page: 14, pages: 63 },
  progressUnavailable: false,
};

describe("the hero", () => {
  test("something new plays what Continue would, not an older half-watched episode", () => {
    const fresh: HomeEntry = {
      source: "jellyfin",
      key: "jellyfin:new:s1",
      titleKey: "jellyfin:s1",
      item: episode("e9", 9),
      play: episode("e2", 2, 30 * MINUTE),
      newCount: 1,
      started: true,
    };
    const continuing: HomeEntry = {
      source: "jellyfin",
      key: "jellyfin:e6",
      titleKey: "jellyfin:s1",
      item: episode("e6", 6),
    };
    expect(
      heroModel({ entry: fresh, reason: "new", continuing }, context)?.action
        .run,
    ).toMatchObject({ kind: "play", item: { Id: "e6" } });
  });

  test("a new episode of a show in progress resumes the episode you were in", () => {
    const entry: HomeEntry = {
      source: "jellyfin",
      key: "jellyfin:new:s1",
      titleKey: "jellyfin:s1",
      item: episode("e5", 5),
      play: episode("e4", 4, 30 * MINUTE),
      newCount: 1,
      started: true,
    };
    const model = heroModel({ entry, reason: "new" }, context);
    expect(model).toMatchObject({
      eyebrow: "New episode",
      title: "Saltwater Kings",
      meta: "S2 · E5 is out",
      action: { label: "Resume · S2 · E4", run: { kind: "play" } },
      open: { pathname: "/series/[id]", params: { id: "s1" } },
    });
  });

  test("an episode not started says Play", () => {
    const entry: HomeEntry = {
      source: "jellyfin",
      key: "jellyfin:new:s1",
      titleKey: "jellyfin:s1",
      item: { Id: "s1", Type: "Series", Name: "Saltwater Kings" },
      play: episode("e5", 5),
      newCount: 3,
      started: true,
    };
    expect(heroModel({ entry, reason: "new" }, context)).toMatchObject({
      eyebrow: "3 new episodes",
      action: { label: "Play · S2 · E5" },
    });
  });

  test("new chapters read on from the saved page", () => {
    const entry: HomeEntry = {
      source: "manhwa",
      key: "manhwa:new:tidebound",
      titleKey: "manhwa:tidebound",
      series: tidebound,
      newCount: 2,
      started: true,
    };
    expect(heroModel({ entry, reason: "new" }, context)).toMatchObject({
      eyebrow: "2 new chapters",
      meta: "Chapters 53, 54",
      kind: "manhwa",
      action: {
        label: "Resume · Chapter 52",
        run: {
          kind: "open",
          href: {
            pathname: "/(auth)/manhwa-reader/[bookId]",
            params: { bookId: "b52", seriesId: "tidebound", page: "14" },
          },
        },
      },
    });
  });

  test("the next episode of a show says which one it is", () => {
    const entry: HomeEntry = {
      source: "jellyfin",
      key: "jellyfin:e5",
      titleKey: "jellyfin:s1",
      item: episode("e5", 5),
      play: episode("e5", 5),
      nextUp: true,
    };
    const model = heroModel({ entry, reason: "continue" }, context);
    expect(model?.meta).toBe("S2 · E5 · Next up");
  });

  test("a chapter not started says Read and opens at its start", () => {
    const entry: HomeEntry = {
      source: "manhwa",
      key: "manhwa:b53",
      titleKey: "manhwa:tidebound",
      series: {
        ...tidebound,
        newChapters: [],
        resume: { bookId: "b53", number: "53", page: 1, pages: 40 },
      },
    };
    const model = heroModel({ entry, reason: "continue" }, context);
    expect(model?.eyebrow).toBe("Continue reading");
    expect(model?.action.label).toBe("Read · Chapter 53");
    expect(model?.action.run).toEqual({
      kind: "open",
      href: {
        pathname: "/(auth)/manhwa-reader/[bookId]",
        params: { bookId: "b53", seriesId: "tidebound" },
      },
    });
  });
});

describe("the cards", () => {
  test("a New for you episode opens its show, with the badge and no bar", () => {
    const entry: HomeEntry = {
      source: "jellyfin",
      key: "jellyfin:new:s1",
      titleKey: "jellyfin:s1",
      item: episode("e5", 5, 10 * MINUTE),
      newCount: 1,
    };
    expect(newCard(entry, context)).toMatchObject({
      title: "Saltwater Kings",
      subtitle: "S2 · E5",
      progress: undefined,
      badges: { newCount: 1, newLabel: "New" },
      route: { pathname: "/series/[id]", params: { id: "s1" } },
    });
  });

  test("a Continue card is keyed by its entry and marks a downloaded episode", () => {
    const entry: HomeEntry = {
      source: "jellyfin",
      key: "jellyfin:e4",
      titleKey: "jellyfin:s1",
      item: episode("e4", 4, 30 * MINUTE),
    };
    expect(continueCard(entry, context)).toMatchObject({
      id: "jellyfin:e4",
      badges: { downloaded: true },
      progress: { left: "18 min left" },
    });
  });
});
