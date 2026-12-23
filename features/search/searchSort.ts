import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import orderBy from "lodash/orderBy";

/** Fewer votes than this say little: one fan's 10 would lead the list. */
const ENOUGH_VOTES = 20;

/** The sorts Discover's search offers. Each has the one order that makes sense. */
export const SEERR_SORTS = ["Relevance", "Popularity", "Rating"] as const;
export type SeerrSort = (typeof SEERR_SORTS)[number];

interface SeerrResult {
  popularity?: number;
  voteAverage?: number;
  voteCount?: number;
}

/** Relevance is the server's order, the exact title first. */
export const sortSeerrResults = <T extends object>(
  results: T[] | undefined,
  sort: SeerrSort,
  title: (result: T) => string | undefined,
  query: string,
): T[] => {
  // A person has no votes.
  const facts = (result: T) => result as SeerrResult;
  const values: Record<SeerrSort, ((result: T) => number | boolean)[]> = {
    Relevance: [
      (result) => title(result)?.toLowerCase() === query.toLowerCase(),
    ],
    Popularity: [(result) => facts(result).popularity ?? 0],
    Rating: [
      (result) => (facts(result).voteCount ?? 0) >= ENOUGH_VOTES,
      (result) => facts(result).voteAverage ?? 0,
    ],
  };
  return orderBy(
    results,
    values[sort],
    values[sort].map(() => "desc" as const),
  );
};

/** The sorts the Library search offers. Relevance is the server's order. */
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
