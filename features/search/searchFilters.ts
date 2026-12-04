export type SearchType = "Library" | "Discover";

// Library results stay cached while the Discover tab is open.
export const showSearchSort = (query: string) => query.length > 0;
