import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { wholeShows } from "./wholeShows";

const episode = (id: string, series: string): BaseItemDto => ({
  Id: id,
  Type: "Episode",
  Name: `Episode ${id}`,
  SeriesId: series,
  SeriesName: `Show ${series}`,
  SeriesPrimaryImageTag: "poster",
});

test("a single new episode stands for its show, with the show's poster", () => {
  expect(wholeShows([episode("1", "a")])).toEqual([
    expect.objectContaining({
      Id: "a",
      Type: "Series",
      Name: "Show a",
      ImageTags: { Primary: "poster" },
    }),
  ]);
});

test("a show is listed once, where its newest episode was", () => {
  const film: BaseItemDto = { Id: "film", Type: "Movie", Name: "Film" };
  const show: BaseItemDto = { Id: "a", Type: "Series", Name: "Show a" };
  expect(
    wholeShows([episode("2", "a"), film, show, episode("1", "a")]).map(
      ({ Id }) => Id,
    ),
  ).toEqual(["a", "film"]);
});

test("an episode without a show stays itself", () => {
  const stray: BaseItemDto = { Id: "1", Type: "Episode", Name: "Pilot" };
  expect(wholeShows([stray])).toEqual([stray]);
});

test("a season stands for its show too", () => {
  const season = {
    ...episode("s2", "a"),
    Type: "Season",
    Name: "Season 2",
  } satisfies BaseItemDto;
  expect(wholeShows([season, episode("9", "a")])).toEqual([
    expect.objectContaining({ Id: "a", Type: "Series", Name: "Show a" }),
  ]);
});
