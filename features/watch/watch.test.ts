import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { KeyValueStorage } from "@/features/manhwa/progress/progressQueue";
import { SortByOption, SortOrderOption } from "@/utils/atoms/filters";
import {
  DEFAULT_GRID_PREFS,
  isFiltered,
  parseGridPrefs,
  readGridPrefs,
  writeGridPrefs,
} from "./gridPrefs";
import { upNextEntries, visibleLibraries } from "./useWatchData";

jest.mock("@/features/home/useHomeFeed", () => ({}));

const view = (id: string, CollectionType?: string): BaseItemDto =>
  ({ Id: id, Name: id, CollectionType }) as BaseItemDto;

const played = (iso: string) => ({
  UserData: { Key: "k", LastPlayedDate: iso },
});

describe("visibleLibraries", () => {
  test("leaves out the hidden ones and books, in the server's order", () => {
    const views = [
      view("movies", "movies"),
      view("books", "books"),
      view("shows", "tvshows"),
      view("hidden", "movies"),
    ];
    expect(visibleLibraries(views, ["hidden"]).map((v) => v.Id)).toEqual([
      "movies",
      "shows",
    ]);
  });
});

describe("upNextEntries", () => {
  test("one card per show, the episode in progress first; films stay out", () => {
    const entries = upNextEntries(
      [
        { Id: "film", Type: "Movie", ...played("2026-12-01T10:00:00Z") },
        {
          Id: "e4",
          Type: "Episode",
          SeriesId: "s1",
          ...played("2026-11-30T10:00:00Z"),
        },
      ],
      [
        { Id: "e5", Type: "Episode", SeriesId: "s1" },
        { Id: "x2", Type: "Episode", SeriesId: "s2" },
      ],
      [],
    );
    expect(entries.map((entry) => entry.key)).toEqual([
      "jellyfin:e4",
      "jellyfin:x2",
    ]);
  });
});

describe("grid preferences", () => {
  const memory = (): KeyValueStorage => {
    const data = new Map<string, string>();
    return {
      getString: (key) => data.get(key),
      set: (key, value) => {
        data.set(key, value);
      },
      remove: (key) => {
        data.delete(key);
      },
    };
  };

  test("are kept per library", () => {
    const storage = memory();
    writeGridPrefs(storage, "films-4k", {
      ...DEFAULT_GRID_PREFS,
      sortBy: SortByOption.DateCreated,
      sortOrder: SortOrderOption.Descending,
      genres: ["Drama"],
    });
    expect(readGridPrefs(storage, "films-4k")).toMatchObject({
      sortBy: SortByOption.DateCreated,
      sortOrder: SortOrderOption.Descending,
      genres: ["Drama"],
    });
    // Another library of the same kind keeps its own.
    expect(readGridPrefs(storage, "films")).toEqual(DEFAULT_GRID_PREFS);
  });

  test("read defensively", () => {
    expect(
      parseGridPrefs({ sortBy: "Nope", sortOrder: 3, genres: [1, "Crime"] }),
    ).toEqual({ ...DEFAULT_GRID_PREFS, genres: ["Crime"] });
    expect(parseGridPrefs("x")).toEqual(DEFAULT_GRID_PREFS);
    // A sort an older version had: its order goes with it, or Z comes first.
    expect(
      parseGridPrefs({ sortBy: "AirTime", sortOrder: "Descending" }),
    ).toEqual(DEFAULT_GRID_PREFS);
    expect(
      parseGridPrefs({ sortBy: "ProductionYear", sortOrder: "Descending" }),
    ).toMatchObject({ sortBy: "PremiereDate", sortOrder: "Descending" });
  });

  test("a filter, a genre or a year counts as filtered; the sort does not", () => {
    expect(isFiltered(DEFAULT_GRID_PREFS)).toBe(false);
    expect(
      isFiltered({ ...DEFAULT_GRID_PREFS, sortBy: SortByOption.DateCreated }),
    ).toBe(false);
    expect(isFiltered({ ...DEFAULT_GRID_PREFS, years: ["2024"] })).toBe(true);
  });
});
