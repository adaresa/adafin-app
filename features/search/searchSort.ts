import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import orderBy from "lodash/orderBy";
import type { TvResult } from "@/features/seerr/types";
import { type SeerrTitle, seerrTitleName } from "./model";

/** Fewer votes than this say little: one fan's 10 would lead the list. */
const ENOUGH_VOTES = 20;

/** The sorts the TV's search offers. Relevance is the server's order. */
export const LIBRARY_SORTS = [
  "Relevance",
  "Rating",
  "Year",
  "Added",
  "Name",
] as const;
export type LibrarySort = (typeof LIBRARY_SORTS)[number];

const libraryValue: Record<
  Exclude<LibrarySort, "Relevance">,
  (item: BaseItemDto) => string | number | undefined
> = {
  Rating: (item) => item.CommunityRating ?? undefined,
  Year: (item) => item.ProductionYear ?? undefined,
  Added: (item) =>
    item.DateCreated ? Date.parse(item.DateCreated) : undefined,
  Name: (item) => (item.SortName ?? item.Name ?? undefined)?.toLowerCase(),
};

// Sorted in the app, so the same ten results come back whatever the engine.
// Names go from A to Z, the rest from the most; what has no value goes last.
export const sortLibraryResults = (
  items: BaseItemDto[] | undefined,
  sort: LibrarySort,
): BaseItemDto[] | undefined => {
  if (!items || sort === "Relevance") return items;
  const value = libraryValue[sort];
  return [...items].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    if (x === undefined) return y === undefined ? 0 : 1;
    if (y === undefined) return -1;
    if (typeof x === "string" && typeof y === "string") {
      return x.localeCompare(y);
    }
    return (y as number) - (x as number);
  });
};

export const seerrTitleDate = (title: SeerrTitle) =>
  "releaseDate" in title ? title.releaseDate : (title as TvResult).firstAirDate;

/** The same sorts for what can be requested; relevance puts the exact title first. */
export const sortSeerrTitles = (
  titles: SeerrTitle[],
  sort: LibrarySort,
  query: string,
): SeerrTitle[] => {
  const nameOf = (title: SeerrTitle) => seerrTitleName(title).toLowerCase();
  switch (sort) {
    case "Relevance":
      return orderBy(
        titles,
        (title) => nameOf(title) === query.trim().toLowerCase(),
        "desc",
      );
    case "Rating":
      return orderBy(
        titles,
        [
          (title) => (title.voteCount ?? 0) >= ENOUGH_VOTES,
          (title) => title.voteAverage ?? 0,
        ],
        ["desc", "desc"],
      );
    case "Year":
      return orderBy(titles, (title) => seerrTitleDate(title) ?? "", "desc");
    case "Name":
      return orderBy(titles, nameOf);
    // None of them was ever added.
    case "Added":
      return titles;
  }
};
