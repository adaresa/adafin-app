import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";

// The native queue holds only the tracks loaded so far, so an app queue index does not
// address it and an index past its end is rejected. These resolve a track by id instead.
interface NativeTrack {
  id?: string;
}

/** Native index of a track, -1 while not loaded; `appIndex` tells apart a track queued twice. */
export const nativeIndexOf = (
  nativeQueue: NativeTrack[],
  trackId: string | null | undefined,
  appIndex?: number,
): number => {
  if (!trackId) return -1;
  if (appIndex !== undefined && nativeQueue[appIndex]?.id === trackId) {
    return appIndex;
  }
  return nativeQueue.findIndex((track) => track.id === trackId);
};

/** Insert point keeping the app queue's order: before the first later loaded track, else append. */
export const nativeInsertIndexFor = (
  appQueue: BaseItemDto[],
  appIndex: number,
  nativeQueue: NativeTrack[],
): number | undefined => {
  // One pass over each queue: the background load asks this once per track.
  const loadedAt = new Map<string, number>();
  nativeQueue.forEach((track, nativeIndex) => {
    if (track.id && !loadedAt.has(track.id))
      loadedAt.set(track.id, nativeIndex);
  });

  for (let i = appIndex + 1; i < appQueue.length; i++) {
    const id = appQueue[i].Id;
    const nativeIndex = id ? loadedAt.get(id) : undefined;
    if (nativeIndex !== undefined) return nativeIndex;
  }
  return undefined;
};

let lastEdit: Promise<unknown> = Promise.resolve();

// Native queue edits run one at a time, in order: the background load adds tracks between a
// read-then-act edit's round trips. Keep network requests out of `edit`.
export const editNativeQueue = <T>(edit: () => Promise<T>): Promise<T> => {
  const run = lastEdit.then(edit);
  // A failed edit must not fail the ones behind it.
  lastEdit = run.catch(() => undefined);
  return run;
};
