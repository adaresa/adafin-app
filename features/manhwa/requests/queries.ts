import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useMemo } from "react";
import {
  MANHWA_REQUESTS_MIN_QUERY,
  MANHWA_REQUESTS_POLL_MS,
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
  fetchCatalog,
  fetchDetails,
  fetchListing,
  type Listing,
  type RequestableTitle,
  requestsBaseUrl,
  requestUrls,
  sendRequest,
} from "./api";
import { readableSeries, settling, titleStanding } from "./state";

/** The routes' base and the session, once both can be used. */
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
    key: (...parts: (string | number)[]) =>
      manhwaQueryKeys.requests(context.server, context.userId, ...parts),
  };
};

const pollWhileLoading = (query: { state: { data?: { loading: boolean } } }) =>
  query.state.data?.loading ? MANHWA_REQUESTS_POLL_MS : false;

export const useManhwaCatalog = (enabled = true) => {
  const { session, base, on, key } = useManhwaRequests();
  return useQuery({
    queryKey: key("catalog"),
    queryFn: ({ signal }) => fetchCatalog(session!, base!, signal),
    enabled: enabled && on,
    retry: retryManhwaQuery,
    retryDelay: manhwaRetryDelay,
    staleTime: MANHWA_REQUESTS_STALE_MS,
    refetchInterval: (query) =>
      settling(query.state.data) ? MANHWA_REQUESTS_SETTLING_POLL_MS : false,
  });
};

export const useManhwaSearch = (text: string, enabled: boolean) => {
  const { session, base, on, key } = useManhwaRequests();
  const query = text.trim();
  return useQuery<Listing>({
    queryKey: key("search", query),
    queryFn: ({ signal }) =>
      fetchListing(session!, requestUrls(base!).search(query), signal),
    enabled: enabled && on && query.length >= MANHWA_REQUESTS_MIN_QUERY,
    retry: retryManhwaQuery,
    retryDelay: manhwaRetryDelay,
    staleTime: MANHWA_REQUESTS_STALE_MS,
    refetchInterval: pollWhileLoading,
    placeholderData: (previous) => previous,
  });
};

export const useManhwaBrowse = (mode: BrowseMode, enabled: boolean) => {
  const { session, base, on, key } = useManhwaRequests();
  return useQuery<Listing>({
    queryKey: key("browse", mode),
    queryFn: ({ signal }) =>
      fetchListing(session!, requestUrls(base!).browse(mode), signal),
    enabled: enabled && on,
    retry: retryManhwaQuery,
    retryDelay: manhwaRetryDelay,
    staleTime: MANHWA_REQUESTS_STALE_MS,
    refetchInterval: pollWhileLoading,
  });
};

export const useManhwaDetails = (titleId: number | undefined) => {
  const { session, base, on, key } = useManhwaRequests();
  return useQuery({
    queryKey: key("details", titleId ?? 0),
    queryFn: ({ signal }) => fetchDetails(session!, base!, titleId!, signal),
    enabled: on && titleId !== undefined,
    retry: retryManhwaQuery,
    retryDelay: manhwaRetryDelay,
    staleTime: MANHWA_REQUESTS_STALE_MS,
    refetchInterval: pollWhileLoading,
  });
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

/** The cover, with the headers it needs. */
export const useCover = () => {
  const { session, base } = useManhwaRequests();
  return (titleId: number) => {
    if (!base) return { uri: undefined, headers: undefined };
    const uri = requestUrls(base).cover(titleId);
    return { uri, headers: session?.imageHeaders(uri) };
  };
};
