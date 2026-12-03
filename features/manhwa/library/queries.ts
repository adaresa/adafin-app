import { useQuery } from "@tanstack/react-query";
// From expo-router, never "@react-navigation/*": expo-router 58 bundles its
// own copy of React Navigation, so the package's hooks find no navigator and
// throw (the tab crashed on open). `bun run guards` checks this.
import { useIsFocused } from "expo-router";
import { useAtomValue } from "jotai";
import { useEffect } from "react";
import {
  MANHWA_CHAPTERS_STALE_MS,
  MANHWA_QUERY_RETRIES,
  MANHWA_RETRY_BASE_MS,
  MANHWA_RETRY_MAX_MS,
} from "@/constants/Manhwa";
import { fetchChapters } from "@/features/manhwa/api/chapters";
import {
  type LibrarySeries,
  parseLibrary,
} from "@/features/manhwa/api/library";
import { manhwaQueryKeys } from "@/features/manhwa/api/queryKeys";
import { useReconcileDownloads } from "@/features/manhwa/downloads/useDownloads";
import {
  chaptersBehindLibrary,
  libraryFreshness,
} from "@/features/manhwa/library/freshness";
import { ManhwaUnavailableError } from "@/features/manhwa/session/ManhwaSession";
import {
  manhwaAccessAtom,
  manhwaFeatureAtom,
  manhwaSessionAtom,
} from "@/features/manhwa/session/state";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { serverKey } from "@/utils/capabilities/parse";

/** Only "temporarily unavailable" is worth retrying; the rest is definite. */
export const retryManhwaQuery = (failureCount: number, error: unknown) =>
  error instanceof ManhwaUnavailableError &&
  failureCount < MANHWA_QUERY_RETRIES;

export const manhwaRetryDelay = (attempt: number, error: unknown) =>
  (error instanceof ManhwaUnavailableError ? error.retryAfterMs : undefined) ??
  Math.min(MANHWA_RETRY_MAX_MS, MANHWA_RETRY_BASE_MS * 2 ** attempt);

/** What every manhwa screen needs: the session, the feature, whose data. */
export const useManhwaContext = () => {
  const session = useAtomValue(manhwaSessionAtom);
  const feature = useAtomValue(manhwaFeatureAtom);
  const { access, generation } = useAtomValue(manhwaAccessAtom);
  const basePath = useAtomValue(apiAtom)?.basePath;
  const userId = useAtomValue(userAtom)?.Id;
  return {
    session,
    feature,
    access,
    generation,
    server: basePath ? serverKey(basePath) : "",
    userId: userId ?? "",
    ready: Boolean(
      session && feature && basePath && userId && access.state === "ready",
    ),
  };
};

/**
 * The library. `poll` is for Read, where new chapters show: it asks once a
 * minute while in front. Elsewhere the cached answer serves for minutes
 * (`libraryFreshness`).
 */
export const useManhwaLibrary = ({ poll = false }: { poll?: boolean } = {}) => {
  const { session, feature, server, userId, ready } = useManhwaContext();
  const focused = useIsFocused();
  const { staleTime, refetchInterval } = libraryFreshness({ poll, focused });
  return useQuery({
    queryKey: manhwaQueryKeys.library(server, userId),
    queryFn: async ({ signal }) => {
      const body = await session!.requestJson(feature!.libraryUrl, { signal });
      return parseLibrary(body, feature!.libraryUrl);
    },
    enabled: ready,
    retry: retryManhwaQuery,
    retryDelay: manhwaRetryDelay,
    staleTime,
    refetchInterval,
    refetchIntervalInBackground: false,
  });
};

/**
 * A series' chapters. Fresh for minutes, and asked again when `library`, the
 * screen's own library query, was asked since and counts more chapters than
 * the list holds.
 */
export const useManhwaChapters = (
  seriesId: string | undefined,
  library?: { data?: LibrarySeries[]; dataUpdatedAt: number },
) => {
  const { session, feature, server, userId, ready } = useManhwaContext();
  const query = useQuery({
    queryKey: manhwaQueryKeys.chapters(server, userId, seriesId ?? ""),
    queryFn: ({ signal }) =>
      fetchChapters(
        (url) => session!.requestJson(url, { signal }),
        feature!.komgaUrl,
        seriesId!,
      ),
    enabled: ready && Boolean(seriesId),
    retry: retryManhwaQuery,
    retryDelay: manhwaRetryDelay,
    staleTime: MANHWA_CHAPTERS_STALE_MS,
  });
  const behind = chaptersBehindLibrary({
    chapters: query.data,
    chaptersAt: query.dataUpdatedAt,
    libraryCount: library?.data?.find((entry) => entry.id === seriesId)
      ?.chapters,
    libraryAt: library?.dataUpdatedAt ?? 0,
  });
  const { refetch, isFetching } = query;
  useEffect(() => {
    if (behind && !isFetching) void refetch();
  }, [behind, isFetching, refetch]);
  // Every load of a chapter list checks this series' downloads against it.
  useReconcileDownloads(seriesId, query.data, undefined);
  return query;
};
