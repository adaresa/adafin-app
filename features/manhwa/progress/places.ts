import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { MANHWA_KNOWN_PLACES_STORAGE_KEY } from "@/constants/Manhwa";
import { type Chapter, nextToRead } from "@/features/manhwa/api/chapters";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import { manhwaQueryKeys } from "@/features/manhwa/api/queryKeys";
import { storage } from "@/utils/mmkv";
import {
  type KnownPlace,
  KnownPlaces,
  type NextChapter,
  newestBySeries,
  placeFromEntry,
  withNewestPlace,
} from "./knownPlaces";
import type { ProgressScope } from "./progressQueue";
import { progressQueue } from "./progressSync";

export const knownPlaces = new KnownPlaces(
  storage,
  MANHWA_KNOWN_PLACES_STORAGE_KEY,
);

/** The device's own last read of a chapter: still queued, or sent and kept. */
export const lastPlaceIn = (
  scope: ProgressScope,
  bookId: string,
): { position: number; modified: string } | undefined => {
  const queued = progressQueue.latest(scope, bookId);
  if (queued) return { position: queued.position, modified: queued.modified };
  const kept = knownPlaces
    .all()
    .find(
      (place) =>
        place.serverKey === scope.serverKey &&
        place.userId === scope.userId &&
        place.bookId === bookId,
    );
  return kept
    ? { position: kept.page, modified: new Date(kept.at).toISOString() }
    : undefined;
};

export interface PlacesScope {
  /** `serverKey()` of the server. */
  server: string;
  userId: string;
}

/** Kept places plus reads still queued; a new map whenever one is recorded. */
export const useKnownPlaces = ({
  server,
  userId,
}: PlacesScope): ReadonlyMap<string, KnownPlace> => {
  const version = useSyncExternalStore(
    knownPlaces.subscribe,
    () => knownPlaces.version,
  );
  return useMemo(() => {
    void version;
    const queued = progressQueue
      .pending()
      .map((entry) => placeFromEntry(entry))
      .filter((place) => place !== undefined);
    return newestBySeries([...knownPlaces.all(), ...queued], {
      serverKey: server,
      userId,
    });
  }, [version, server, userId]);
};

/** A finished chapter moves on when the series' chapter list is cached. */
export const useNewestPlace = ({ server, userId }: PlacesScope) => {
  const queryClient = useQueryClient();
  const places = useKnownPlaces({ server, userId });

  const nextChapter = useCallback(
    (seriesId: string, bookId: string): NextChapter | undefined => {
      const chapters = queryClient.getQueryData<Chapter[]>(
        manhwaQueryKeys.chapters(server, userId, seriesId),
      );
      const next = chapters && nextToRead(chapters, bookId);
      if (!next) return undefined;
      const started = next.progress && !next.progress.completed;
      return {
        bookId: next.id,
        number: next.number,
        pages: next.pagesCount,
        ...(started ? { page: next.progress?.page } : {}),
      };
    },
    [queryClient, server, userId],
  );

  return useCallback(
    (series: LibrarySeries): LibrarySeries =>
      withNewestPlace(series, places.get(series.id), nextChapter),
    [places, nextChapter],
  );
};

export const useNewestLibrary = (
  library: readonly LibrarySeries[] | undefined,
  scope: PlacesScope,
): LibrarySeries[] | undefined => {
  const newest = useNewestPlace(scope);
  return useMemo(() => library?.map(newest), [library, newest]);
};
