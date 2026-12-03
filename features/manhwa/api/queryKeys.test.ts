import { QueryClient } from "@tanstack/react-query";
import {
  isManhwaListKey,
  manhwaQueryKeys,
  markManhwaListsStale,
} from "./queryKeys";

describe("markManhwaListsStale", () => {
  test("marks every library and chapter list stale and asks for none of them", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY } },
    });
    const library = manhwaQueryKeys.library("server", "user");
    const chapters = manhwaQueryKeys.chapters("server", "user", "series");
    const pages = manhwaQueryKeys.pages("server", "user", "book");
    const other = ["home", "manhwa"];
    for (const key of [library, chapters, pages, other]) {
      queryClient.setQueryData(key, ["cached"]);
    }
    const fetchQuery = jest.spyOn(queryClient, "fetchQuery");

    await markManhwaListsStale(queryClient);

    const stale = (key: readonly unknown[]) =>
      queryClient.getQueryState(key)?.isInvalidated;
    expect(stale(library)).toBe(true);
    expect(stale(chapters)).toBe(true);
    // A chapter's pages never change, and the rest of the app is not ours.
    expect(stale(pages)).toBe(false);
    expect(stale(other)).toBe(false);
    expect(fetchQuery).not.toHaveBeenCalled();
    expect(queryClient.isFetching()).toBe(0);
    queryClient.clear();
  });

  test("only library and chapter keys count as lists", () => {
    expect(isManhwaListKey(manhwaQueryKeys.library("s", "u"))).toBe(true);
    expect(isManhwaListKey(manhwaQueryKeys.chapters("s", "u", "x"))).toBe(true);
    expect(isManhwaListKey(manhwaQueryKeys.pages("s", "u", "b"))).toBe(false);
    expect(isManhwaListKey(["library"])).toBe(false);
  });
});
