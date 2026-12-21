import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import {
  pickInitialSeason,
  rememberedValue,
  showPlayTarget,
  sortSeasons,
} from "./seasons";

const season = (index?: number, name?: string): BaseItemDto => ({
  Id: `s${index ?? name}`,
  Type: "Season",
  IndexNumber: index,
  Name: name ?? (index !== undefined ? `Season ${index}` : undefined),
});

describe("pickInitialSeason", () => {
  const seasons = [season(0, "Specials"), season(1), season(2), season(3)];

  test("opens on the season asked for", () => {
    expect(pickInitialSeason(seasons, 2)?.IndexNumber).toBe(2);
  });
  test("opens on season 1 when the one asked for is not there", () => {
    expect(pickInitialSeason(seasons, 9)?.IndexNumber).toBe(1);
  });
  test("opens on season 1 when nothing is asked for", () => {
    expect(pickInitialSeason(seasons)?.IndexNumber).toBe(1);
  });
  test("opens on the specials when there is no season 1", () => {
    expect(
      pickInitialSeason([season(0, "Specials"), season(2)])?.IndexNumber,
    ).toBe(0);
  });
  test("opens on the first listed when nothing else fits", () => {
    expect(pickInitialSeason([season(4), season(5)])?.IndexNumber).toBe(4);
  });
  test("is nothing for a show without seasons", () => {
    expect(pickInitialSeason([])).toBeUndefined();
  });
});

describe("rememberedValue", () => {
  test("is a season's number, or its name without one", () => {
    expect(rememberedValue(season(2))).toBe(2);
    expect(rememberedValue(season(undefined, "Extras"))).toBe("Extras");
  });
});

describe("sortSeasons", () => {
  test("puts numbered seasons in order and unnumbered ones last", () => {
    expect(
      sortSeasons([season(3), season(undefined, "Extras"), season(1)]).map(
        (s) => s.Name,
      ),
    ).toEqual(["Season 1", "Season 3", "Extras"]);
  });
});

describe("showPlayTarget", () => {
  const ep = (
    id: string,
    data: {
      Played?: boolean;
      PlaybackPositionTicks?: number;
      LastPlayedDate?: string;
    } = {},
  ): BaseItemDto => ({
    Id: id,
    Type: "Episode",
    UserData: { Key: id, ...data },
  });
  const first = (list: readonly BaseItemDto[]) => list[0];

  test("resumes an episode in progress before anything else", () => {
    const list = [ep("a"), ep("b", { PlaybackPositionTicks: 5 }), ep("c")];
    expect(showPlayTarget(list, "c", first)?.Id).toBe("b");
  });
  test("resumes the episode in progress that was watched last", () => {
    const list = [
      ep("s1e2", {
        PlaybackPositionTicks: 5,
        LastPlayedDate: "2026-01-05T20:00:00Z",
      }),
      ep("s3e4", {
        PlaybackPositionTicks: 5,
        LastPlayedDate: "2026-12-01T20:00:00Z",
      }),
    ];
    expect(showPlayTarget(list, undefined, first)?.Id).toBe("s3e4");
  });
  test("plays Next Up over an episode left before the last one finished", () => {
    // Home's Continue shows the same episode.
    const list = [
      ep("s1e2", {
        PlaybackPositionTicks: 5,
        LastPlayedDate: "2026-01-05T20:00:00Z",
      }),
      ep("s3e4", { Played: true, LastPlayedDate: "2026-12-01T20:00:00Z" }),
      ep("s3e5"),
    ];
    expect(showPlayTarget(list, "s3e5", first)?.Id).toBe("s3e5");
    // With no Next Up in the list, the one in progress is still the best answer.
    expect(showPlayTarget(list, undefined, () => list[2])?.Id).toBe("s1e2");
  });
  test("plays Next Up, not the first unwatched", () => {
    // Season 3 watched, season 1 never: Next Up is after the last watched.
    const list = [ep("s1e1"), ep("s3e6", { Played: true }), ep("s3e7")];
    expect(showPlayTarget(list, "s3e7", first)?.Id).toBe("s3e7");
  });
  test("falls back to upstream's target without Next Up", () => {
    const list = [ep("a", { Played: true }), ep("b")];
    expect(showPlayTarget(list, undefined, () => list[1])?.Id).toBe("b");
    // A Next Up id the list does not have is no answer either.
    expect(showPlayTarget(list, "gone", () => list[1])?.Id).toBe("b");
  });
});
