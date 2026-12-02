import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import {
  MediaStatus,
  MediaType,
  type MovieResult,
  type Results,
  type TvResult,
} from "@/features/seerr/types";
import {
  MatchRank,
  matchRank,
  mergeWatch,
  normalizeTitle,
  notInLibrary,
  scopeShows,
  searchSeries,
} from "./model";

const item = (
  Id: string,
  Name: string,
  Type: "Movie" | "Series" | "Episode",
  SeriesName?: string,
): BaseItemDto => ({ Id, Name, Type, SeriesName });

const series = (id: string, title: string): LibrarySeries => ({
  id,
  title,
  author: "",
  status: "",
  genres: [],
  description: "",
  chapters: 10,
  read: 0,
  newChapters: [],
  resume: null,
  progressUnavailable: false,
});

const movie = (
  id: number,
  title: string,
  mediaInfo?: MovieResult["mediaInfo"],
): MovieResult =>
  ({ id, title, mediaType: MediaType.MOVIE, mediaInfo }) as MovieResult;
const show = (
  id: number,
  name: string,
  mediaInfo?: TvResult["mediaInfo"],
): TvResult => ({ id, name, mediaType: MediaType.TV, mediaInfo }) as TvResult;

describe("matchRank", () => {
  test("orders exact, prefix, word prefix, contains, all words", () => {
    expect(matchRank("Dune", "dune")).toBe(MatchRank.Exact);
    expect(matchRank("Dune: Part Two", "dune")).toBe(MatchRank.Prefix);
    expect(matchRank("The Dune Saga", "dune")).toBe(MatchRank.WordPrefix);
    expect(matchRank("Fortunes", "tune")).toBe(MatchRank.Contains);
    expect(matchRank("Kings of the Sea", "sea kings")).toBe(MatchRank.AllWords);
    expect(matchRank("Arrakis", "dune")).toBe(MatchRank.Other);
  });

  test("ignores case, accents and punctuation", () => {
    expect(normalizeTitle("  Amélie!  Poulain ")).toBe("amelie poulain");
    expect(matchRank("Amélie", "amelie")).toBe(MatchRank.Exact);
    expect(matchRank("Spider-Man: Homecoming", "spider man")).toBe(
      MatchRank.Prefix,
    );
  });
});

describe("mergeWatch", () => {
  test("ranks films and shows together, best match first", () => {
    const { titles } = mergeWatch(
      {
        movies: [
          item("m1", "The Lantern Keeper", "Movie"),
          item("m2", "Lantern", "Movie"),
        ],
        series: [
          item("s1", "Lanterns of the Bay", "Series"),
          item("s2", "Old Lanterns", "Series"),
        ],
      },
      "lantern",
    );
    expect(titles.map((t) => t.Id)).toEqual(["m2", "s1", "m1", "s2"]);
  });

  test("keeps the server's order among equals, films before shows at the same place", () => {
    const { titles } = mergeWatch(
      {
        movies: [item("m1", "Sea A", "Movie"), item("m2", "Sea B", "Movie")],
        series: [item("s1", "Sea C", "Series"), item("s2", "Sea D", "Series")],
      },
      "sea",
    );
    expect(titles.map((t) => t.Id)).toEqual(["m1", "s1", "m2", "s2"]);
  });

  test("ranks episodes apart, by their name, then a half step behind by their show's", () => {
    const { titles, episodes } = mergeWatch(
      {
        episodes: [
          item("e1", "Pilot", "Episode", "Harbor"),
          item("e2", "Harbor", "Episode", "Saltwater"),
          item("e3", "Harbor Lights", "Episode", "Saltwater"),
        ],
      },
      "harbor",
    );
    expect(titles).toEqual([]);
    expect(episodes.map((e) => e.Id)).toEqual(["e2", "e1", "e3"]);
  });

  test("an item in two answers appears once; one without an id never", () => {
    const shared = item("x", "Dune", "Movie");
    const { titles } = mergeWatch(
      {
        movies: [shared, { Name: "Dune", Type: "Movie" }],
        series: [shared],
      },
      "dune",
    );
    expect(titles.map((t) => t.Id)).toEqual(["x"]);
  });

  test("missing answers are empty lists", () => {
    expect(mergeWatch({}, "x")).toEqual({ titles: [], episodes: [] });
  });
});

describe("searchSeries", () => {
  const library = [
    series("1", "Tidebound"),
    series("2", "The Lantern Keeper"),
    series("3", "Lantern"),
    series("4", "Absolute Threshold"),
  ];

  test("finds every word, best match first, A to Z among equals", () => {
    expect(searchSeries(library, "lantern").map((s) => s.id)).toEqual([
      "3",
      "2",
    ]);
    expect(searchSeries(library, "keeper lantern").map((s) => s.id)).toEqual([
      "2",
    ]);
  });

  test("nothing typed finds nothing", () => {
    expect(searchSeries(library, "  ")).toEqual([]);
  });
});

describe("notInLibrary", () => {
  test("keeps films and shows the library lacks, in Seerr's order", () => {
    const results: Results[] = [
      movie(1, "Missing"),
      {
        id: 9,
        mediaType: "person",
        name: "Someone",
      } as Results,
      show(2, "Owned", {
        status: MediaStatus.AVAILABLE,
      } as TvResult["mediaInfo"]),
      show(3, "Half", {
        status: MediaStatus.PARTIALLY_AVAILABLE,
        jellyfinMediaId: "j3",
      } as TvResult["mediaInfo"]),
      movie(4, "Found here", {
        status: MediaStatus.PROCESSING,
        jellyfinMediaId: "j4",
      } as MovieResult["mediaInfo"]),
      movie(1, "Missing again"),
    ];
    expect(
      notInLibrary(results, new Set(["j3", "j4"]), 10).map((r) => r.id),
    ).toEqual([1, 3]);
  });

  test("a film and a show may share a TMDB id", () => {
    expect(
      notInLibrary([movie(5, "A"), show(5, "B")], new Set(), 10).length,
    ).toBe(2);
  });

  test("stops at the limit", () => {
    expect(
      notInLibrary([movie(1, "A"), movie(2, "B")], new Set(), 1).length,
    ).toBe(1);
  });
});

test("scopes choose the sections", () => {
  expect(scopeShows("all")).toEqual({ watch: true, read: true });
  expect(scopeShows("watch")).toEqual({ watch: true, read: false });
  expect(scopeShows("read")).toEqual({ watch: false, read: true });
});
