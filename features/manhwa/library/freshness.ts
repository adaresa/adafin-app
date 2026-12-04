import { type QueryClient, useIsRestoring } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import {
  MANHWA_LIBRARY_REFRESH_MS,
  MANHWA_LIBRARY_STALE_MS,
} from "@/constants/Manhwa";
import type { Chapter } from "@/features/manhwa/api/chapters";
import { markManhwaListsStale } from "@/features/manhwa/api/queryKeys";
import { onAppForeground } from "@/utils/onAppForeground";

/** Only Read polls (while in front); other screens use the cache for minutes. */
export const libraryFreshness = ({
  poll,
  focused,
}: {
  poll: boolean;
  focused: boolean;
}): { staleTime: number; refetchInterval: number | false } => ({
  staleTime: poll ? MANHWA_LIBRARY_REFRESH_MS : MANHWA_LIBRARY_STALE_MS,
  refetchInterval: poll && focused ? MANHWA_LIBRARY_REFRESH_MS : false,
});

/** The library, asked since, counts more chapters than the cached list holds. */
export const chaptersBehindLibrary = ({
  chapters,
  chaptersAt,
  libraryCount,
  libraryAt,
}: {
  chapters: readonly Chapter[] | undefined;
  chaptersAt: number;
  libraryCount: number | undefined;
  libraryAt: number;
}): boolean =>
  chapters !== undefined &&
  libraryCount !== undefined &&
  libraryAt > chaptersAt &&
  libraryCount > chapters.length;

/**
 * At most once per library answer: a failed ask leaves the list behind, and
 * each end of a fetch would otherwise start the next one.
 */
export const useCatchUpWithLibrary = ({
  behind,
  libraryAt,
  fetching,
  refetch,
}: {
  behind: boolean;
  libraryAt: number;
  fetching: boolean;
  refetch: () => Promise<unknown>;
}) => {
  const askedFor = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!behind || fetching || askedFor.current === libraryAt) return;
    askedFor.current = libraryAt;
    void refetch().catch(() => undefined);
  }, [behind, fetching, libraryAt, refetch]);
};

/**
 * Marks every manhwa list stale (without fetching) at launch and on each
 * foreground: another device may have read meanwhile. At launch it waits for
 * the cache restore, which puts answers back as fresh and would undo the mark.
 */
export const useStaleManhwaListsOnReturn = (
  queryClient: QueryClient | undefined,
) => {
  const restoring = useIsRestoring();
  useEffect(() => {
    if (!queryClient || restoring) return;
    void markManhwaListsStale(queryClient);
    return onAppForeground(() => void markManhwaListsStale(queryClient));
  }, [queryClient, restoring]);
};
