/**
 * The app's one store of known places (`knownPlaces.ts`), and the hooks the
 * library screens read it through.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { MANHWA_KNOWN_PLACES_STORAGE_KEY } from "@/adafin/constants";
import type { Chapter } from "@/features/manhwa/api/chapters";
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
import { progressQueue } from "./progressSync";

export const knownPlaces = new KnownPlaces(
  storage,
  MANHWA_KNOWN_PLACES_STORAGE_KEY,
);

/** Whose places: `serverKey()` of the server, and the Jellyfin user. */
export interface PlacesScope {
  server: string;
  userId: string;
}

/**
 * A function that gives a series as the device's newest place has it (the
 * reader's rule, see `withNewestPlace`): the places kept by the reader, and
 * any read still in the progress queue. A finished chapter moves on to the
 * next one when the series' chapter list is in the cache. A new function
 * whenever the reader records a place.
 */
/**
 * The device's newest place per series: the places kept by the reader and
 * any read still in the progress queue. A new map whenever the reader
 * records a place.
 */
export const useKnownPlaces = ({
  server,
  userId,
}: PlacesScope): ReadonlyMap<string, KnownPlace> => {
  const version = useSyncExternalStore(
    knownPlaces.subscribe,
    () => knownPlaces.version,
  );
  return useMemo(() => {
    // `version` changes when the reader records a place.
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

export const useNewestPlace = ({ server, userId }: PlacesScope) => {
  const queryClient = useQueryClient();
  const places = useKnownPlaces({ server, userId });

  const nextChapter = useCallback(
    (seriesId: string, bookId: string): NextChapter | undefined => {
      const chapters = queryClient.getQueryData<Chapter[]>(
        manhwaQueryKeys.chapters(server, userId, seriesId),
      );
      if (!chapters) return undefined;
      const at = chapters.findIndex((chapter) => chapter.id === bookId);
      const next = at >= 0 ? chapters[at + 1] : undefined;
      return next
        ? { bookId: next.id, number: next.number, pages: next.pagesCount }
        : undefined;
    },
    [queryClient, server, userId],
  );

  return useCallback(
    (series: LibrarySeries): LibrarySeries =>
      withNewestPlace(series, places.get(series.id), nextChapter),
    [places, nextChapter],
  );
};

/** A library with the device's newest places applied. */
export const useNewestLibrary = (
  library: readonly LibrarySeries[] | undefined,
  scope: PlacesScope,
): LibrarySeries[] | undefined => {
  const newest = useNewestPlace(scope);
  return useMemo(() => library?.map(newest), [library, newest]);
};
