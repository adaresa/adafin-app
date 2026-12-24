import { useIsFocused } from "expo-router";
import { useMemo } from "react";
import {
  useManhwaCatalog,
  useManhwaRequests,
} from "@/features/manhwa/requests/queries";
import { myRequests } from "@/features/manhwa/requests/state";
import type { MediaRequest } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import { mergeRequests, requestKinds } from "./myRequests";
import { useMyRequests } from "./useSearchData";

/**
 * The signed-in user's Seerr and manhwa requests, merged. A server whose
 * manhwa requests are missing or failing (no feature, a 404) leaves Seerr's
 * alone, as before; with no Seerr, a manhwa failure is the list's failure.
 * A profile the server keeps out of manhwa has no manhwa side at all.
 */
export const useYourRequests = (enabled: boolean) => {
  const { seerrApi } = useSeerr();
  const manhwa = useManhwaRequests();
  const seerr = useMyRequests(enabled, useIsFocused());
  const catalog = useManhwaCatalog(enabled);

  const seerrOffered = Boolean(seerrApi);
  const manhwaOffered = manhwa.offered;
  // Only a catalog that never loaded fails the side: a failed poll keeps the
  // rows it already has.
  const manhwaFailed =
    manhwaOffered &&
    ((catalog.isError && catalog.data === undefined) ||
      manhwa.access.state === "unavailable");
  const manhwaLive = manhwaOffered && !manhwaFailed;

  const seerrRows = useMemo(
    () =>
      (seerr.data?.pages ?? []).flatMap(
        (page) => page?.results ?? [],
      ) as MediaRequest[],
    [seerr.data],
  );
  const seerrComplete =
    !seerrOffered || seerr.isError || (seerr.isSuccess && !seerr.hasNextPage);
  const entries = useMemo(
    () =>
      mergeRequests(
        seerrOffered ? seerrRows : [],
        manhwaLive ? myRequests(catalog.data) : [],
        seerrComplete,
      ),
    [seerrOffered, seerrRows, manhwaLive, catalog.data, seerrComplete],
  );

  const seerrLoading = seerrOffered && seerr.isPending;
  // Retries and a session still connecting included: with nothing else on
  // screen, the list waits for them rather than calling itself empty.
  const manhwaLoading =
    manhwaLive && catalog.data === undefined && !catalog.isError;
  // Seerr's rows wait only for the catalog's first answer, never for its
  // retries or a slow session, so a struggling manhwa service never holds
  // them back for long.
  const manhwaFirstTry =
    manhwaLive && manhwa.on && catalog.isPending && catalog.failureCount === 0;

  return {
    entries: seerrLoading || manhwaFirstTry ? [] : entries,
    /** Which services the list stands for; undefined: none is set up. */
    // A failing manhwa side drops out beside Seerr; alone, it is still the list.
    kinds: requestKinds({
      seerr: seerrOffered,
      manhwa: manhwaLive || (manhwaOffered && !seerrOffered),
    }),
    /** A first load still under way: the list isn't empty yet. */
    pending: seerrLoading || manhwaLoading,
    failed: seerrOffered ? seerr.isError : manhwaFailed,
    /** Seerr failed; manhwa's rows still show, so the list says so itself. */
    seerrFailed: seerrOffered && seerr.isError,
    refetch: () =>
      Promise.all([
        seerrOffered ? seerr.refetch() : undefined,
        // An unavailable session is asked again, as Read's retry does; the
        // catalog follows once it's ready.
        manhwaOffered && manhwa.access.state === "unavailable"
          ? manhwa.session?.exchange()
          : manhwaOffered && manhwa.on
            ? catalog.refetch()
            : undefined,
      ]),
    hasNextPage: seerrOffered && Boolean(seerr.hasNextPage),
    isFetchingNextPage: seerr.isFetchingNextPage,
    nextPageFailed: seerr.isFetchNextPageError,
    fetchNextPage: () => seerr.fetchNextPage(),
  };
};
