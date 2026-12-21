import { DiscoverSliderType, MediaType } from "@/features/seerr/types";
import {
  genreMediaOf,
  genreQuery,
  genreTileImageSize,
  searchGenreHref,
  TOP_RATED_MIN_VOTES,
} from "./genres";

const now = new Date("2026-12-21T19:00:00Z");

describe("genreQuery", () => {
  test("Popular asks by popularity", () => {
    expect(genreQuery(MediaType.MOVIE, "27", "popular", now)).toEqual({
      genre: "27",
      sortBy: "popularity.desc",
    });
  });

  test("Top rated leaves out titles with too few votes", () => {
    expect(genreQuery(MediaType.TV, "18", "top_rated", now)).toEqual({
      genre: "18",
      sortBy: "vote_average.desc",
      voteCountGte: TOP_RATED_MIN_VOTES,
    });
  });

  test("Newest stops at today, by release for films and first air for shows", () => {
    expect(genreQuery(MediaType.MOVIE, "27", "newest", now)).toEqual({
      genre: "27",
      sortBy: "primary_release_date.desc",
      primaryReleaseDateLte: "2026-12-21",
    });
    expect(genreQuery(MediaType.TV, "16", "newest", now)).toEqual({
      genre: "16",
      sortBy: "first_air_date.desc",
      firstAirDateLte: "2026-12-21",
    });
  });
});

describe("the genre route", () => {
  test("carries the medium as upstream's slider type, and reads it back", () => {
    const movie = searchGenreHref(MediaType.MOVIE, { id: 27, name: "Horror" });
    expect(movie.params).toEqual({
      genreId: "27",
      name: "Horror",
      type: String(DiscoverSliderType.MOVIE_GENRES),
    });
    expect(genreMediaOf(movie.params.type)).toBe(MediaType.MOVIE);
    const show = searchGenreHref(MediaType.TV, { id: 16, name: "Animation" });
    expect(genreMediaOf(show.params.type)).toBe(MediaType.TV);
  });

  test("a route without a type is read as shows, as upstream's page did", () => {
    expect(genreMediaOf(undefined)).toBe(MediaType.TV);
  });
});

test("a tile's artwork is the genre's duotone, black for one Seerr has no colour for", () => {
  expect(genreTileImageSize(27)).toMatch(/^w780_filter\(duotone,\w+,\w+\)$/);
  expect(genreTileImageSize(123456)).toBe(genreTileImageSize(0));
});
