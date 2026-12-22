import { MediaType } from "@/features/seerr/types";
import {
  filtered,
  NO_FILTERS,
  TOP_RATED_MIN_VOTES,
  titleQuery,
} from "./titleQuery";

const now = new Date("2026-12-21T19:00:00Z");
const movies = (
  sort: Parameters<typeof titleQuery>[2],
  filters = NO_FILTERS,
  scope = {},
) => titleQuery(MediaType.MOVIE, scope, sort, filters, now);

describe("titleQuery", () => {
  test("Popular asks by popularity, for the genre or studio alone", () => {
    expect(movies("popular", NO_FILTERS, { genre: "27" })).toEqual({
      genre: "27",
      sortBy: "popularity.desc",
    });
    expect(movies("popular", NO_FILTERS, { studio: "420" })).toEqual({
      studio: "420",
      sortBy: "popularity.desc",
    });
  });

  test("Top rated leaves out titles with too few votes", () => {
    expect(movies("top_rated")).toEqual({
      sortBy: "vote_average.desc",
      voteCountGte: TOP_RATED_MIN_VOTES,
    });
  });

  test("Newest stops at today, by release for films and first air for shows", () => {
    expect(movies("newest")).toEqual({
      sortBy: "primary_release_date.desc",
      primaryReleaseDateLte: "2026-12-21",
    });
    expect(
      titleQuery(MediaType.TV, { network: "213" }, "newest", NO_FILTERS, now),
    ).toEqual({
      network: "213",
      sortBy: "first_air_date.desc",
      firstAirDateLte: "2026-12-21",
    });
  });

  test("a decade is its first day to its last", () => {
    expect(movies("popular", { ...NO_FILTERS, period: "1990" })).toMatchObject({
      primaryReleaseDateGte: "1990-01-01",
      primaryReleaseDateLte: "1999-12-31",
    });
    const older = movies("popular", { ...NO_FILTERS, period: "older" });
    expect(older.primaryReleaseDateLte).toBe("1989-12-31");
    expect(older).not.toHaveProperty("primaryReleaseDateGte");
  });

  test("Newest in a decade ends with the decade, or today in this one", () => {
    const until = (period: "2010" | "2020") =>
      movies("newest", { ...NO_FILTERS, period }).primaryReleaseDateLte;
    expect(until("2010")).toBe("2019-12-31");
    expect(until("2020")).toBe("2026-12-21");
  });

  test("a language is asked for only when one is chosen", () => {
    expect(movies("popular", { ...NO_FILTERS, language: "ko" }).language).toBe(
      "ko",
    );
    expect(movies("popular")).not.toHaveProperty("language");
  });
});

test("any choice counts as filtered", () => {
  expect(filtered(NO_FILTERS)).toBe(false);
  expect(filtered({ ...NO_FILTERS, period: "2020" })).toBe(true);
  expect(filtered({ ...NO_FILTERS, language: "ko" })).toBe(true);
});
