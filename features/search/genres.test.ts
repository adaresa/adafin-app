import { DiscoverSliderType, MediaType } from "@/features/seerr/types";
import {
  companyMediaOf,
  genreMediaOf,
  genreTileImageSize,
  searchCompanyHref,
  searchGenreHref,
} from "./genres";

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

test("a company route tells studios' films from networks' shows", () => {
  const company = { id: 213, name: "Netflix", image: "/logo.png" };
  const network = searchCompanyHref(MediaType.TV, company);
  expect(network.params).toEqual({
    companyId: "213",
    name: "Netflix",
    image: "/logo.png",
    type: String(DiscoverSliderType.NETWORKS),
  });
  expect(companyMediaOf(network.params.type)).toBe(MediaType.TV);
  const studio = searchCompanyHref(MediaType.MOVIE, company);
  expect(companyMediaOf(studio.params.type)).toBe(MediaType.MOVIE);
});
