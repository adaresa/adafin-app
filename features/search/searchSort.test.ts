import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { SeerrTitle } from "@/features/search/model";
import {
  type LibrarySort,
  sortLibraryResults,
  sortSeerrTitles,
} from "@/features/search/searchSort";

const item = (
  name: string,
  fields: Partial<BaseItemDto> = {},
): BaseItemDto => ({
  Name: name,
  ...fields,
});
const names = (items?: BaseItemDto[]) => items?.map((i) => i.Name);

describe("sortLibraryResults", () => {
  const items = [
    item("Big Buck Bunny", {
      CommunityRating: 6.5,
      ProductionYear: 2008,
      DateCreated: "2026-10-06T10:00:00Z",
    }),
    item("sintel", {
      CommunityRating: 7.2,
      ProductionYear: 2010,
      DateCreated: "2026-10-01T10:00:00Z",
    }),
    item("Elephants Dream", { ProductionYear: 2006 }),
  ];

  // Relevance is the order the server answered with.
  test("keeps the server's order for relevance", () => {
    expect(names(sortLibraryResults(items, "Relevance"))).toEqual([
      "Big Buck Bunny",
      "sintel",
      "Elephants Dream",
    ]);
  });

  test("sorts by name, whatever the case", () => {
    expect(names(sortLibraryResults(items, "Name"))).toEqual([
      "Big Buck Bunny",
      "Elephants Dream",
      "sintel",
    ]);
  });

  test("sorts by year", () => {
    expect(names(sortLibraryResults(items, "Year"))).toEqual([
      "sintel",
      "Big Buck Bunny",
      "Elephants Dream",
    ]);
  });

  test("sorts by date added", () => {
    expect(names(sortLibraryResults(items, "Added"))).toEqual([
      "Big Buck Bunny",
      "sintel",
      "Elephants Dream",
    ]);
  });

  // A title without a rating says nothing about where it ranks.
  test("sorts by rating, what has none last", () => {
    expect(names(sortLibraryResults(items, "Rating"))).toEqual([
      "sintel",
      "Big Buck Bunny",
      "Elephants Dream",
    ]);
  });

  test("leaves the results it was given alone", () => {
    const before = names(items);
    sortLibraryResults(items, "Name");
    expect(names(items)).toEqual(before);
  });
});

describe("sortSeerrTitles", () => {
  const titles = [
    {
      mediaType: "movie",
      title: "Barbie Mysteries",
      voteCount: 3,
      voteAverage: 10,
      releaseDate: "2024-01-01",
    },
    {
      mediaType: "movie",
      title: "Barbie",
      voteCount: 900,
      voteAverage: 6,
      releaseDate: "2023-07-19",
    },
    {
      mediaType: "tv",
      name: "Barbie Dreamtopia",
      voteCount: 400,
      voteAverage: 8,
      firstAirDate: "2025-05-01",
    },
  ] as SeerrTitle[];
  const sorted = (sort: LibrarySort) =>
    sortSeerrTitles(titles, sort, "barbie").map((title) =>
      "title" in title ? title.title : title.name,
    );

  test.each<[LibrarySort, string[]]>([
    // The server's order, the exact title first.
    ["Relevance", ["Barbie", "Barbie Mysteries", "Barbie Dreamtopia"]],
    // A handful of votes says little.
    ["Rating", ["Barbie Dreamtopia", "Barbie", "Barbie Mysteries"]],
    ["Year", ["Barbie Dreamtopia", "Barbie Mysteries", "Barbie"]],
    ["Name", ["Barbie", "Barbie Dreamtopia", "Barbie Mysteries"]],
    ["Added", ["Barbie Mysteries", "Barbie", "Barbie Dreamtopia"]],
  ])("%s", (sort, expected) => {
    expect(sorted(sort)).toEqual(expected);
  });
});
