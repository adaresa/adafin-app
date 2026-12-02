import { useQuery } from "@tanstack/react-query";
// From expo-router, never "@react-navigation/*": expo-router 58 bundles its
// own copy of React Navigation, so the package's hooks find no navigator and
// throw (the tab crashed on open). `bun run guards` checks this.
import { useIsFocused } from "expo-router";
import { useAtomValue } from "jotai";
import { serverKey } from "@/adafin/capabilities/parse";
import {
  MANHWA_LIBRARY_REFRESH_MS,
  MANHWA_QUERY_RETRIES,
  MANHWA_RETRY_BASE_MS,
  MANHWA_RETRY_MAX_MS,
} from "@/adafin/constants";
import { fetchChapters } from "@/features/manhwa/api/chapters";
import { parseLibrary } from "@/features/manhwa/api/library";
import { manhwaQueryKeys } from "@/features/manhwa/api/queryKeys";
import { useReconcileDownloads } from "@/features/manhwa/downloads/useDownloads";
import { ManhwaUnavailableError } from "@/features/manhwa/session/ManhwaSession";
import {
  manhwaAccessAtom,
  manhwaFeatureAtom,
  manhwaSessionAtom,
} from "@/features/manhwa/session/state";
import { apiAtom, userAtom } from "@/utils/atoms/api";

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

export const useManhwaLibrary = () => {
  const { session, feature, server, userId, ready } = useManhwaContext();
  const focused = useIsFocused();
  return useQuery({
    queryKey: manhwaQueryKeys.library(server, userId),
    queryFn: async ({ signal }) => {
      const body = await session!.requestJson(feature!.libraryUrl, { signal });
      return parseLibrary(body, feature!.libraryUrl);
    },
    enabled: ready,
    retry: retryManhwaQuery,
    retryDelay: manhwaRetryDelay,
    // Once a minute while the library is in front, as the web hub does.
    refetchInterval: focused ? MANHWA_LIBRARY_REFRESH_MS : false,
    refetchIntervalInBackground: false,
  });
};

export const useManhwaChapters = (seriesId: string | undefined) => {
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
  });
  // Every load of a chapter list checks this series' downloads against it.
  useReconcileDownloads(seriesId, query.data, undefined);
  return query;
};
