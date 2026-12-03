import { type QueryClient, useIsRestoring } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import {
  MANHWA_LIBRARY_REFRESH_MS,
  MANHWA_LIBRARY_STALE_MS,
} from "@/constants/Manhwa";
import type { Chapter } from "@/features/manhwa/api/chapters";
import { markManhwaListsStale } from "@/features/manhwa/api/queryKeys";
import { onAppForeground } from "@/utils/onAppForeground";

/**
 * How the library stays fresh on a screen. Read polls it once a minute while
 * in front, where new chapters show; every other screen uses the cached answer
 * for minutes and never polls.
 */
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

/**
 * Whether a cached chapter list is behind the library: the library, asked
 * since, counts more chapters than the list holds. The list is then asked
 * again however fresh it is, so a new chapter the library shows is on the
 * series page too. Asked once: the answer is newer than the library after.
 */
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
 * Asks for a chapter list again when it is behind the library, at most once
 * per library answer. A failed ask leaves the list's time where it was, so the
 * list stays behind; without the memory, each end of a fetch would start the
 * next one, retries and all, for as long as the page is open. The next
 * library answer allows one more ask.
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
 * Marks every library and chapter list stale, without asking for any, when the
 * app comes back: at launch, once the persisted cache is restored, and at each
 * return to the foreground. They are fresh for minutes otherwise, and a read on
 * another device may have happened while the app was away; the next screen to
 * show one asks again. At launch it waits for the restore, which puts the
 * persisted answers back as fresh and would undo an earlier mark.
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
