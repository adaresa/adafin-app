import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import {
  type SeerrSort,
  sortLibraryResults,
  sortSeerrResults,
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

describe("sortSeerrResults", () => {
  const results = [
    { title: "Barbie Mysteries", voteCount: 3, voteAverage: 10, popularity: 5 },
    { title: "Barbie", voteCount: 900, voteAverage: 6, popularity: 80 },
    { title: "Barbie 2", voteCount: 400, voteAverage: 8, popularity: 20 },
  ];
  const sorted = (sort: SeerrSort) =>
    sortSeerrResults(results, sort, (r) => r.title, "barbie").map(
      (r) => r.title,
    );

  test("keeps the server's order for relevance, the exact title first", () => {
    expect(sorted("Relevance")).toEqual([
      "Barbie",
      "Barbie Mysteries",
      "Barbie 2",
    ]);
  });

  test("puts the most popular first", () => {
    expect(sorted("Popularity")).toEqual([
      "Barbie",
      "Barbie 2",
      "Barbie Mysteries",
    ]);
  });

  test("puts the best rated first, but not on a handful of votes", () => {
    expect(sorted("Rating")).toEqual([
      "Barbie 2",
      "Barbie",
      "Barbie Mysteries",
    ]);
  });
});
