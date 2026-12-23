import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import i18next, { type TFunction } from "i18next";
import en from "@/translations/en.json";
import {
  episodeShort,
  playText,
  seriesProgress,
  videoEyebrow,
  videoMeta,
  yearSpan,
} from "./presentation";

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

const MINUTE = 600_000_000;

const episode = (
  season: number,
  number: number,
  data: Partial<NonNullable<BaseItemDto["UserData"]>> = {},
  extra: Partial<BaseItemDto> = {},
): BaseItemDto => ({
  Id: `e${season}-${number}`,
  Type: "Episode",
  Name: `Episode ${number}`,
  ParentIndexNumber: season,
  IndexNumber: number,
  RunTimeTicks: 48 * MINUTE,
  UserData: { Key: "", ...data },
  ...extra,
});

describe("episodeShort", () => {
  test("names the season and the episode", () => {
    expect(episodeShort(t, episode(2, 4))).toBe("S2 E4");
  });
  test("names the episode alone without a season", () => {
    expect(episodeShort(t, { IndexNumber: 7 })).toBe("E7");
  });
  test("is nothing without an episode number", () => {
    expect(episodeShort(t, { ParentIndexNumber: 1 })).toBeUndefined();
  });
});

describe("yearSpan", () => {
  test("is one year for a show that ended the year it started", () => {
    expect(yearSpan({ StartDate: "2020-03-01", EndDate: "2020-11-01" })).toBe(
      "2020",
    );
  });
  test("spans the years a show ran", () => {
    expect(yearSpan({ StartDate: "2019-01-10", EndDate: "2023-05-01" })).toBe(
      "2019–2023",
    );
  });
  test("leaves the end open for a show still airing", () => {
    expect(yearSpan({ StartDate: "2025-02-01", Status: "Continuing" })).toBe(
      "2025–",
    );
  });
  test("falls back to the production year", () => {
    expect(yearSpan({ ProductionYear: 1999 })).toBe("1999");
  });
});

describe("videoMeta", () => {
  test("a show: years, genre, rating and seasons", () => {
    expect(
      videoMeta(
        t,
        {
          Type: "Series",
          StartDate: "2025-01-01",
          Status: "Continuing",
          Genres: ["Drama", "Thriller"],
          OfficialRating: "TV-14",
        },
        2,
      ),
    ).toEqual(["2025–", "Drama", "TV-14", "2 seasons"]);
  });
  test("a show with one season says so in the singular", () => {
    expect(videoMeta(t, { Type: "Series" }, 1)).toEqual(["1 season"]);
  });
  test("a film: year, genre, rating and length", () => {
    expect(
      videoMeta(t, {
        Type: "Movie",
        ProductionYear: 2024,
        Genres: ["Comedy"],
        OfficialRating: "PG",
        RunTimeTicks: 114 * MINUTE,
      }),
    ).toEqual(["2024", "Comedy", "PG", "1 h 54 min"]);
  });
  test("an episode: its show, its year and its length", () => {
    expect(
      videoMeta(
        t,
        episode(
          2,
          4,
          {},
          {
            SeriesName: "Saltwater Kings",
            PremiereDate: "2025-10-02T00:00:00Z",
          },
        ),
      ),
    ).toEqual(["Saltwater Kings", "2025", "48 min"]);
  });
});

describe("videoEyebrow", () => {
  test("names an episode's place in its show", () => {
    expect(videoEyebrow(t, episode(2, 4))).toBe("Show · S2 E4");
  });
  test("names the kind of a show and a film", () => {
    expect(videoEyebrow(t, { Type: "Series" })).toBe("Show");
    expect(videoEyebrow(t, { Type: "Movie" })).toBe("Movie");
  });
});

describe("playText", () => {
  test("resumes a film in progress, with what is left", () => {
    expect(
      playText(t, {
        Type: "Movie",
        RunTimeTicks: 100 * MINUTE,
        UserData: { Key: "", PlaybackPositionTicks: 28 * MINUTE },
      }),
    ).toEqual({
      label: "Resume",
      side: "1 h 12 min left",
      fraction: 0.28,
    });
  });
  test("plays a film not started, with nothing else", () => {
    expect(playText(t, { Type: "Movie", RunTimeTicks: MINUTE })).toEqual({
      label: "Play",
    });
  });
  test("plays a watched film again and says it was watched", () => {
    expect(
      playText(t, { Type: "Movie", UserData: { Key: "", Played: true } }),
    ).toEqual({ label: "Play", side: "Watched", fraction: 1 });
  });
  test("offers to resume a watched film that was started again", () => {
    expect(
      playText(t, {
        Type: "Movie",
        RunTimeTicks: 100 * MINUTE,
        UserData: {
          Key: "",
          Played: true,
          PlaybackPositionTicks: 28 * MINUTE,
        },
      }),
    ).toEqual({ label: "Resume", side: "1 h 12 min left", fraction: 0.28 });
  });
  test("names the episode a show's button opens", () => {
    expect(
      playText(t, episode(2, 4, { PlaybackPositionTicks: 30 * MINUTE }), {
        forSeries: true,
      }),
    ).toMatchObject({ label: "Resume · S2 E4", side: "18 min left" });
    expect(playText(t, episode(1, 1), { forSeries: true })).toEqual({
      label: "Play · S1 E1",
    });
  });
  test("a finished show starts over at its first episode", () => {
    expect(
      playText(t, episode(1, 1, { Played: true }), { forSeries: true }),
    ).toEqual({ label: "Play · S1 E1", side: undefined, fraction: undefined });
  });
});

describe("seriesProgress", () => {
  test("counts the watched episodes the library has", () => {
    expect(
      seriesProgress(t, [
        episode(1, 1, { Played: true }),
        episode(1, 2, { Played: true }),
        episode(1, 3),
        // A missing episode is not one to watch.
        episode(1, 4, {}, { LocationType: "Virtual" }),
      ]),
    ).toEqual({ line: "2 of 3 episodes watched", fraction: 2 / 3 });
  });
  test("is nothing for a show without episodes", () => {
    expect(seriesProgress(t, [])).toEqual({});
    expect(seriesProgress(t, undefined)).toEqual({});
  });
});
