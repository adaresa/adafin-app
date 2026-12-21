import {
  type QueryKey,
  type UseQueryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
// From expo-router, never "@react-navigation/*": see useManhwaLibrary.
import { useIsFocused } from "expo-router";
import { useAtomValue } from "jotai";
import { useEffect, useMemo, useState } from "react";
import {
  MANHWA_REQUESTS_MIN_QUERY,
  MANHWA_REQUESTS_POLL_MAX_MS,
  MANHWA_REQUESTS_POLL_MS,
  MANHWA_REQUESTS_SETTLING_POLL_MAX_MS,
  MANHWA_REQUESTS_SETTLING_POLL_MS,
  MANHWA_REQUESTS_STALE_MS,
} from "@/constants/Manhwa";
import { manhwaQueryKeys } from "@/features/manhwa/api/queryKeys";
import {
  manhwaRetryDelay,
  retryManhwaQuery,
  useManhwaContext,
  useManhwaLibrary,
} from "@/features/manhwa/library/queries";
import { manhwaRequestsOn } from "@/features/search/gating";
import { apiAtom } from "@/utils/atoms/api";
import { currentCapabilitiesAtom } from "@/utils/capabilities/atoms";
import {
  type BrowseMode,
  type Catalog,
  fetchCatalog,
  fetchDetails,
  fetchGenres,
  fetchListing,
  type Listing,
  type ManhwaGenres,
  type RequestableTitle,
  requestsBaseUrl,
  requestUrls,
  sendRequest,
} from "./api";
import { admitRequestCover } from "./covers";
import { nextPoll, readableSeries, settling, titleStanding } from "./state";

// Definite answers: this profile has no manhwa (or no link to it) here.
const SHUT_ACCESS: readonly string[] = ["not_enabled", "unlinked", "denied"];

/**
 * The routes' base and the session. `base` decides whether the feature is
 * offered at all (the server's flag, this build, its own origin); `on` adds a
 * ready session, which the queries need.
 */
export const useManhwaRequests = () => {
  const capabilities = useAtomValue(currentCapabilitiesAtom);
  const basePath = useAtomValue(apiAtom)?.basePath;
  const context = useManhwaContext();
  const base = manhwaRequestsOn(capabilities)
    ? requestsBaseUrl(capabilities?.manhwaRequests, basePath)
    : undefined;
  return {
    ...context,
    base,
    on: Boolean(base) && context.ready,
    /**
     * The feature is there for this user: the server offers it and the
     * session hasn't answered that this profile has no manhwa. Unavailable or
     * still connecting counts: it may come back.
     */
    offered: Boolean(base) && !SHUT_ACCESS.includes(context.access.state),
    /** The session is still being set up: worth waiting for. */
    connecting: context.access.state === "connecting",
    key: (...parts: (string | number)[]) =>
      manhwaQueryKeys.requests(context.server, context.userId, ...parts),
  };
};

/**
 * A query asked again every `interval` while `moving(data)`: never after an
 * error (a 429 included), never off screen, and not past `maxMs`, after which
 * `stalled` is set until the next answer.
 */
const usePolledQuery = <T>(
  options: UseQueryOptions<T, Error, T, QueryKey>,
  moving: (data: T | undefined) => boolean,
  interval: number,
  maxMs: number,
) => {
  const focused = useIsFocused();
  const id = JSON.stringify(options.queryKey);
  const [expired, setExpired] = useState<{ id: string; at: number }>();
  const query = useQuery<T, Error, T, QueryKey>({
    ...options,
    refetchInterval: (current) =>
      nextPoll(
        current.state,
        moving(current.state.data),
        {
          focused,
          stopped:
            expired?.id === id && current.state.dataUpdatedAt <= expired.at,
        },
        interval,
      ),
    refetchIntervalInBackground: false,
  });
  const stopped = expired?.id === id && query.dataUpdatedAt <= expired.at;
  const live = !query.isError && moving(query.data) && !stopped;
  useEffect(() => {
    if (!live) return;
    const timer = setTimeout(() => setExpired({ id, at: Date.now() }), maxMs);
    return () => clearTimeout(timer);
  }, [live, id, maxMs]);
  return { ...query, stalled: stopped && moving(query.data) };
};

const loading = (data: { loading: boolean } | undefined) =>
  data?.loading === true;

export const useManhwaCatalog = (enabled = true) => {
  const { session, base, on, key } = useManhwaRequests();
  return usePolledQuery<Catalog>(
    {
      queryKey: key("catalog"),
      queryFn: ({ signal }) => fetchCatalog(session!, base!, signal),
      enabled: enabled && on,
      retry: retryManhwaQuery,
      retryDelay: manhwaRetryDelay,
      staleTime: MANHWA_REQUESTS_STALE_MS,
    },
    settling,
    MANHWA_REQUESTS_SETTLING_POLL_MS,
    MANHWA_REQUESTS_SETTLING_POLL_MAX_MS,
  );
};

/** Whether the text is long enough to be searched. */
export const searchable = (text: string) =>
  text.trim().length >= MANHWA_REQUESTS_MIN_QUERY;

export const useManhwaSearch = (text: string, enabled: boolean) => {
  const { session, base, on, key } = useManhwaRequests();
  const query = text.trim();
  return usePolledQuery<Listing>(
    {
      queryKey: key("search", query),
      queryFn: ({ signal }) =>
        fetchListing(session!, requestUrls(base!).search(query), signal),
      enabled: enabled && on && searchable(query),
      retry: retryManhwaQuery,
      retryDelay: manhwaRetryDelay,
      staleTime: MANHWA_REQUESTS_STALE_MS,
      placeholderData: (previous) => previous,
    },
    loading,
    MANHWA_REQUESTS_POLL_MS,
    MANHWA_REQUESTS_POLL_MAX_MS,
  );
};

/** A browse row's titles; with a genre, only that genre's. */
export const useManhwaBrowse = (
  mode: BrowseMode,
  enabled: boolean,
  genre?: string,
) => {
  const { session, base, on, key } = useManhwaRequests();
  return usePolledQuery<Listing>(
    {
      queryKey: genre ? key("browse", mode, genre) : key("browse", mode),
      queryFn: ({ signal }) =>
        fetchListing(session!, requestUrls(base!).browse(mode, genre), signal),
      enabled: enabled && on,
      retry: retryManhwaQuery,
      retryDelay: manhwaRetryDelay,
      staleTime: MANHWA_REQUESTS_STALE_MS,
    },
    loading,
    MANHWA_REQUESTS_POLL_MS,
    MANHWA_REQUESTS_POLL_MAX_MS,
  );
};

/** The catalogue's genres. A server without them refuses: no genres, then. */
export const useManhwaGenres = () => {
  const { session, base, on, key } = useManhwaRequests();
  return usePolledQuery<ManhwaGenres>(
    {
      queryKey: key("genres"),
      queryFn: ({ signal }) => fetchGenres(session!, base!, signal),
      enabled: on,
      retry: retryManhwaQuery,
      retryDelay: manhwaRetryDelay,
      staleTime: MANHWA_REQUESTS_STALE_MS,
    },
    loading,
    MANHWA_REQUESTS_POLL_MS,
    MANHWA_REQUESTS_POLL_MAX_MS,
  );
};

/** Only the open sheet's title: details are never fetched for a list. */
export const useManhwaDetails = (titleId: number | undefined) => {
  const { session, base, on, key } = useManhwaRequests();
  return usePolledQuery<{ item?: RequestableTitle; loading: boolean }>(
    {
      queryKey: key("details", titleId ?? 0),
      queryFn: ({ signal }) => fetchDetails(session!, base!, titleId!, signal),
      enabled: on && titleId !== undefined,
      retry: retryManhwaQuery,
      retryDelay: manhwaRetryDelay,
      staleTime: MANHWA_REQUESTS_STALE_MS,
    },
    loading,
    MANHWA_REQUESTS_POLL_MS,
    MANHWA_REQUESTS_POLL_MAX_MS,
  );
};

export const useSendManhwaRequest = () => {
  const { session, base, key } = useManhwaRequests();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (titleId: number) => sendRequest(session!, base!, titleId),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: key("catalog") }),
  });
};

/** Each title's standing against the catalog and Read's library. */
export const useStanding = () => {
  const catalog = useManhwaCatalog();
  const library = useManhwaLibrary();
  const readable = useMemo(
    () => readableSeries(library.data ?? []),
    [library.data],
  );
  return (title: Pick<RequestableTitle, "id" | "title" | "tracked">) =>
    titleStanding(title, catalog.data, readable);
};

/**
 * The cover, with the headers it needs. Its first load waits for a cover
 * place and a request slot (`admitRequestCover`): a list of results asks a
 * few at a time, never all at once, and never ahead of a poll.
 */
export const useCover = () => {
  const { session, base } = useManhwaRequests();
  return (titleId: number) => {
    if (!base) return { uri: undefined, headers: undefined };
    const uri = requestUrls(base).cover(titleId);
    return {
      uri,
      headers: session?.imageHeaders(uri),
      admit: admitRequestCover,
    };
  };
};
