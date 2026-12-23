import {
  isLiveRequest,
  nextRelease,
  type Release,
  releaseLabel,
  releaseLine,
  requestedSeasons,
  waitsForRelease,
} from "./release";
import {
  type MediaRequest,
  MediaRequestStatus,
  MediaStatus,
  MediaType,
  type MovieDetails,
  type TvDetails,
} from "./types";

const now = new Date(2026, 11, 23, 22, 30);
const DIGITAL = 4;
const CINEMA = 3;

const film = (
  ...releases: [country: string, type: number, day: string][]
): MovieDetails =>
  ({
    releases: {
      results: releases.map(([iso_3166_1, type, day]) => ({
        iso_3166_1,
        release_dates: [
          { type, release_date: `${day}T00:00:00.000Z`, certification: "" },
        ],
      })),
    },
  }) as unknown as MovieDetails;

const show = (
  airDate: string | null,
  seasonNumber = 2,
  episodeNumber = 5,
): TvDetails =>
  ({
    nextEpisodeToAir: { airDate, seasonNumber, episodeNumber },
  }) as unknown as TvDetails;

const movieNext = (details: MovieDetails, region = "US") =>
  nextRelease(details, MediaType.MOVIE, { region, seasons: [], now });
const showNext = (details: TvDetails, seasons = [2]) =>
  nextRelease(details, MediaType.TV, { region: "US", seasons, now });

describe("a film's next release", () => {
  test("is its digital date, never the cinema's", () => {
    expect(
      movieNext(
        film(["US", CINEMA, "2026-12-25"], ["US", DIGITAL, "2027-01-14"]),
      ),
    ).toEqual({ kind: "movie", day: "2027-01-14" });
    expect(movieNext(film(["US", CINEMA, "2026-12-25"]))).toBeUndefined();
  });

  test("is the user's region's, else the first anywhere", () => {
    const details = film(
      ["DE", DIGITAL, "2027-01-10"],
      ["US", DIGITAL, "2027-01-14"],
    );
    expect(movieNext(details)?.day).toBe("2027-01-14");
    expect(movieNext(details, "EE")?.day).toBe("2027-01-10");
  });

  test("is over once it is out in any country", () => {
    expect(
      movieNext(
        film(["DE", DIGITAL, "2026-12-20"], ["US", DIGITAL, "2027-01-14"]),
      ),
    ).toBeUndefined();
  });

  test("still counts on the day itself", () => {
    expect(movieNext(film(["US", DIGITAL, "2026-12-23"]))?.day).toBe(
      "2026-12-23",
    );
  });

  test("is nothing without details or dates", () => {
    expect(movieNext({} as MovieDetails)).toBeUndefined();
    expect(
      nextRelease(undefined, MediaType.MOVIE, { region: "US", seasons: [] }),
    ).toBeUndefined();
  });
});

describe("a show's next release", () => {
  test("is the next episode of a season asked for", () => {
    expect(showNext(show("2026-12-25"))).toEqual({
      kind: "episode",
      day: "2026-12-25",
      season: 2,
      episode: 5,
    });
  });

  // Nobody asked for season 3, so the server won't fetch it.
  test("leaves out a season nobody asked for", () => {
    expect(showNext(show("2026-12-25", 3, 1))).toBeUndefined();
  });

  test("leaves out an episode already aired, or without a date", () => {
    expect(showNext(show("2026-12-22"))).toBeUndefined();
    expect(showNext(show(null))).toBeUndefined();
    expect(showNext({} as TvDetails)).toBeUndefined();
  });
});

test("the seasons asked for leave out declined and failed requests", () => {
  const ask = (status: MediaRequestStatus, ...seasons: number[]) =>
    ({
      status,
      seasons: seasons.map((seasonNumber) => ({ seasonNumber })),
    }) as unknown as MediaRequest;
  const requests = [
    ask(MediaRequestStatus.APPROVED, 1, 2),
    ask(MediaRequestStatus.PENDING, 2, 3),
    ask(MediaRequestStatus.DECLINED, 4),
    ask(MediaRequestStatus.FAILED, 5),
  ];
  expect(requestedSeasons(requests)).toEqual([1, 2, 3]);
  expect(requests.map(isLiveRequest)).toEqual([true, true, false, false]);
});

describe("releaseLabel", () => {
  const t = ((key: string, values?: Record<string, unknown>) =>
    `${key.split(".").pop()} ${values?.day} ${values?.season ?? ""}`
      .trim()
      // The day never breaks over two lines.
      .replaceAll("\u00a0", "_")) as never;
  const label = (release: Release) =>
    releaseLabel(t, release, { now, locale: "en-US" });
  const out = (day: string) => label({ kind: "movie", day });

  test("names a near day, then gives the date", () => {
    expect(out("2026-12-23")).toMatch(/^movie_today/);
    expect(out("2026-12-24")).toMatch(/^movie_tomorrow/);
    expect(out("2026-12-29")).toBe("movie_on Tuesday");
    // A week on, "Wednesday" would read as today.
    expect(out("2026-12-30")).toBe("movie_on Dec_30");
  });

  test("gives the year only for a later date of another year", () => {
    expect(out("2027-01-04")).toBe("movie_on Jan_4");
    expect(out("2027-03-14")).toBe("movie_on Mar_14,_2027");
  });

  test("calls a first episode the season's start", () => {
    const episode = { kind: "episode", day: "2026-12-25", season: 3 } as const;
    expect(label({ ...episode, episode: 1 })).toBe("season_on Friday 3");
    expect(label({ ...episode, episode: 2 })).toBe("episode_on Friday 3");
  });
});

describe("waitsForRelease", () => {
  const start = {
    kind: "episode",
    day: "2026-12-25",
    season: 2,
    episode: 1,
  } as const;
  const media = (first: MediaStatus) =>
    ({
      requests: [
        {
          status: MediaRequestStatus.APPROVED,
          seasons: [{ seasonNumber: 1 }, { seasonNumber: 2 }],
        },
      ],
      seasons: [{ seasonNumber: 1, status: first }],
    }) as never;

  test("not while an earlier season is still on its way", () => {
    expect(waitsForRelease(start, media(MediaStatus.PROCESSING))).toBe(false);
    expect(waitsForRelease(start, media(MediaStatus.AVAILABLE))).toBe(true);
  });

  test("not for a later episode, nor without a date", () => {
    expect(
      waitsForRelease({ ...start, episode: 2 }, media(MediaStatus.AVAILABLE)),
    ).toBe(false);
    expect(waitsForRelease(undefined, undefined)).toBe(false);
    expect(
      waitsForRelease({ kind: "movie", day: "2027-01-14" }, undefined),
    ).toBe(true);
  });

  test("on the day itself the server is already looking", () => {
    const t = ((key: string) => key) as never;
    const line = (day: string) =>
      releaseLine(t, { kind: "movie", day }, { now });
    expect(line("2026-12-23")).toBe("adafin.coming_up.fetched_today");
    expect(line("2026-12-24")).toBe("adafin.coming_up.fetched_then");
  });
});
