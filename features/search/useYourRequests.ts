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
 */
export const useYourRequests = (enabled: boolean) => {
  const { seerrApi } = useSeerr();
  const manhwa = useManhwaRequests();
  const seerr = useMyRequests(enabled);
  const catalog = useManhwaCatalog(enabled);

  const seerrOffered = Boolean(seerrApi);
  const manhwaOffered = Boolean(manhwa.base);
  const manhwaFailed =
    manhwaOffered && (catalog.isError || (!manhwa.on && !manhwa.connecting));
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

  // First loads only: a refetch or a next page keeps what is on screen.
  const pending =
    (seerrOffered && seerr.isPending) || (manhwaLive && catalog.isPending);

  return {
    entries: pending ? [] : entries,
    /** Which services the list stands for; undefined: none is set up. */
    // A failing manhwa side drops out beside Seerr; alone, it is still the list.
    kinds: requestKinds({
      seerr: seerrOffered,
      manhwa: manhwaLive || (manhwaOffered && !seerrOffered),
    }),
    /** A first load: both lists wait for it, so neither jumps when the other lands. */
    pending,
    failed: seerrOffered ? seerr.isError : manhwaFailed,
    refetch: () =>
      Promise.all([
        seerrOffered ? seerr.refetch() : undefined,
        manhwaOffered && manhwa.on ? catalog.refetch() : undefined,
      ]),
    hasNextPage: seerrOffered && Boolean(seerr.hasNextPage),
    isFetchingNextPage: seerr.isFetchingNextPage,
    fetchNextPage: () => seerr.fetchNextPage(),
  };
};
