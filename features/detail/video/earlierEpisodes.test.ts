import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { earlierUnwatched } from "./earlierEpisodes";

const episode = (
  season: number,
  number: number,
  extra: Partial<BaseItemDto> = {},
): BaseItemDto => ({
  Id: `s${season}e${number}`,
  ParentIndexNumber: season,
  IndexNumber: number,
  ...extra,
});
const ids = (episodes: BaseItemDto[]) => episodes.map((e) => e.Id);
const watched = { UserData: { Key: "", Played: true } };

describe("earlierUnwatched", () => {
  const show = [
    episode(0, 1),
    episode(0, 2),
    episode(1, 1, watched),
    episode(1, 2),
    episode(2, 1),
    episode(2, 2, { LocationType: "Virtual" }),
    episode(2, 3),
    episode(2, 4),
  ];

  test("takes earlier seasons too, without watched or missing episodes and specials", () => {
    expect(ids(earlierUnwatched(show[6], show))).toEqual(["s1e2", "s2e1"]);
  });

  test("a special counts only the specials before it", () => {
    expect(ids(earlierUnwatched(show[1], show))).toEqual(["s0e1"]);
  });

  test("has none for the first episode, or one without a number", () => {
    expect(earlierUnwatched(show[2], show)).toEqual([]);
    expect(earlierUnwatched({ Id: "x" }, show)).toEqual([]);
    expect(earlierUnwatched(show[6], undefined)).toEqual([]);
  });
});
