import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useCallback } from "react";
import {
  editNativeQueue,
  nativeIndexOf,
  nativeInsertIndexFor,
} from "@/features/music/nativeQueue";
import { getLocalPath } from "@/providers/AudioStorage";
import { getAudioStreamUrl } from "@/utils/jellyfin/audio/getAudioStreamUrl";
import { itemToTrack } from "./queueState";
import { type Track, TrackPlayer } from "./trackPlayer";
import type {
  MusicPlayerCore,
  MusicPlayerState,
  PreparedTrack,
  SetMusicState,
} from "./types";

interface Params {
  core: MusicPlayerCore;
  api: Api | null;
  userId: string | undefined;
  preferLocalAudio: boolean | undefined;
  state: MusicPlayerState;
  setState: SetMusicState;
  playerReadyForControl: () => Promise<boolean>;
  prepareTrack: (
    item: BaseItemDto,
    preferLocal: boolean,
  ) => Promise<PreparedTrack | null>;
  reportCurrentStopped: () => void;
}

/** A stream track, or the cached file when the server gave none (offline). */
const trackFor = (
  api: Api,
  item: BaseItemDto,
  stream: { url: string } | null | undefined,
  cachedUrl: string | null,
  preferLocal: boolean,
): Track | null => {
  if (stream) return itemToTrack(item, stream.url, api, preferLocal);
  if (!cachedUrl) return null;
  console.log(
    `[MusicPlayer] Using cached file (offline) for ${item.Name}: ${cachedUrl}`,
  );
  return itemToTrack(item, cachedUrl, api, true);
};

const asArray = (tracks: BaseItemDto | BaseItemDto[]) =>
  Array.isArray(tracks) ? tracks : [tracks];

/** Adding, removing, moving and jumping within the phone's queue. */
export function useQueueEdits({
  core,
  api,
  userId,
  preferLocalAudio,
  state,
  setState,
  playerReadyForControl,
  prepareTrack,
  reportCurrentStopped,
}: Params) {
  // A stop or account switch bumps the generation and a new start the
  // sequence: both supersede an edit for what was playing. Null when stale.
  const beginEdit = useCallback(async () => {
    const generation = core.sessionGeneration.current;
    const startSequence = core.startSequence.current;
    const isStale = () =>
      generation !== core.sessionGeneration.current ||
      startSequence !== core.startSequence.current;
    if (!(await playerReadyForControl()) || isStale()) return null;
    return isStale;
  }, [core, playerReadyForControl]);

  const addToQueue = useCallback(
    async (tracks: BaseItemDto | BaseItemDto[]) => {
      if (!api || !userId || !TrackPlayer) return;
      const tracksArray = asArray(tracks);
      const preferLocal = preferLocalAudio ?? true;
      const isStale = await beginEdit();
      if (!isStale) return;

      for (const item of tracksArray) {
        if (!item.Id || isStale()) continue;
        const cachedUrl = getLocalPath(item.Id);
        const result = await getAudioStreamUrl(api, userId, item.Id);
        if (isStale()) continue;
        const track = trackFor(api, item, result, cachedUrl, preferLocal);
        if (track) await TrackPlayer.add(track);
      }

      if (isStale()) return;
      setState((prev) => ({
        ...prev,
        queue: [...prev.queue, ...tracksArray],
        originalQueue: [...prev.originalQueue, ...tracksArray],
      }));
    },
    [api, userId, preferLocalAudio, beginEdit, setState],
  );

  const playNext = useCallback(
    async (tracks: BaseItemDto | BaseItemDto[]) => {
      if (!api || !userId || !TrackPlayer) return;
      const tracksArray = asArray(tracks);
      const preferLocal = preferLocalAudio ?? true;
      const isStale = await beginEdit();
      if (!isStale) return;

      for (let i = tracksArray.length - 1; i >= 0; i--) {
        const item = tracksArray[i];
        if (!item.Id || isStale()) continue;
        const cachedUrl = getLocalPath(item.Id);
        const result = await getAudioStreamUrl(api, userId, item.Id);
        // After the round trip: a queue started or stopped meanwhile is
        // shorter, and the native side rejects an index past its end.
        const currentIndex = await TrackPlayer.getActiveTrackIndex();
        const insertIndex = (currentIndex ?? -1) + 1;
        if (isStale()) continue;
        const track = trackFor(api, item, result, cachedUrl, preferLocal);
        if (track) await TrackPlayer.add(track, insertIndex);
      }

      if (isStale()) return;
      setState((prev) => {
        const stateInsertIndex = prev.queueIndex + 1;
        const newQueue = [...prev.queue];
        const newOriginalQueue = [...prev.originalQueue];
        newQueue.splice(stateInsertIndex, 0, ...tracksArray);
        newOriginalQueue.splice(stateInsertIndex, 0, ...tracksArray);
        return { ...prev, queue: newQueue, originalQueue: newOriginalQueue };
      });
    },
    [api, userId, preferLocalAudio, beginEdit, setState],
  );

  const removeFromQueue = useCallback(
    async (index: number) => {
      if (!TrackPlayer || !(await playerReadyForControl())) return;
      const queueLength = (await TrackPlayer.getQueue()).length;
      const currentIndex = await TrackPlayer.getActiveTrackIndex();

      if (index < 0 || index >= queueLength) return;
      if (index === currentIndex) return;

      await TrackPlayer.remove(index);

      setState((prev) => {
        if (index < 0 || index >= prev.queue.length) return prev;
        if (index === prev.queueIndex) return prev;

        const newQueue = [...prev.queue];
        const removedTrack = newQueue.splice(index, 1)[0];
        const newOriginalQueue = prev.originalQueue.filter(
          (t) => t.Id !== removedTrack.Id,
        );
        const newIndex =
          index < prev.queueIndex ? prev.queueIndex - 1 : prev.queueIndex;

        return {
          ...prev,
          queue: newQueue,
          originalQueue: newOriginalQueue,
          queueIndex: newIndex,
        };
      });
    },
    [playerReadyForControl, setState],
  );

  const moveInQueue = useCallback(
    async (fromIndex: number, toIndex: number) => {
      if (!TrackPlayer || !(await playerReadyForControl())) return;
      const queue = await TrackPlayer.getQueue();
      if (
        fromIndex < 0 ||
        fromIndex >= queue.length ||
        toIndex < 0 ||
        toIndex >= queue.length ||
        fromIndex === toIndex
      ) {
        return;
      }

      await TrackPlayer.move(fromIndex, toIndex);

      setState((prev) => {
        const newQueue = [...prev.queue];
        const [movedItem] = newQueue.splice(fromIndex, 1);
        newQueue.splice(toIndex, 0, movedItem);

        let newIndex = prev.queueIndex;
        if (fromIndex === prev.queueIndex) {
          newIndex = toIndex;
        } else if (fromIndex < prev.queueIndex && toIndex >= prev.queueIndex) {
          newIndex = prev.queueIndex - 1;
        } else if (fromIndex > prev.queueIndex && toIndex <= prev.queueIndex) {
          newIndex = prev.queueIndex + 1;
        }

        return { ...prev, queue: newQueue, queueIndex: newIndex };
      });
    },
    [playerReadyForControl, setState],
  );

  // For drag-to-reorder: moves native tracks one by one into the new order,
  // last first so earlier indexes do not shift under it.
  const reorderQueue = useCallback(
    async (newQueue: BaseItemDto[]) => {
      if (!TrackPlayer || !(await playerReadyForControl())) return;
      const currentTrackId = state.currentTrack?.Id;
      const newIndex = currentTrackId
        ? newQueue.findIndex((t) => t.Id === currentTrackId)
        : 0;

      const tpQueue = await TrackPlayer.getQueue();
      const currentPositions = new Map<string, number>();
      tpQueue.forEach((track: Track, idx: number) => {
        currentPositions.set(track.id, idx);
      });

      for (let targetIdx = newQueue.length - 1; targetIdx >= 0; targetIdx--) {
        const trackId = newQueue[targetIdx].Id;
        if (!trackId) continue;

        const currentIdx = currentPositions.get(trackId);
        if (currentIdx !== undefined && currentIdx !== targetIdx) {
          await TrackPlayer.move(currentIdx, targetIdx);

          currentPositions.forEach((pos, id) => {
            if (currentIdx < targetIdx) {
              if (pos > currentIdx && pos <= targetIdx) {
                currentPositions.set(id, pos - 1);
              }
            } else if (pos >= targetIdx && pos < currentIdx) {
              currentPositions.set(id, pos + 1);
            }
          });
          currentPositions.set(trackId, targetIdx);
        }
      }

      setState((prev) => ({
        ...prev,
        queue: newQueue,
        queueIndex: Math.max(newIndex, 0),
        currentTrack: newIndex >= 0 ? newQueue[newIndex] : prev.currentTrack,
      }));
    },
    [state.currentTrack?.Id, playerReadyForControl, setState],
  );

  const clearQueue = useCallback(async () => {
    if (!TrackPlayer || !(await playerReadyForControl())) return;
    // Before reading the queue: the background load stops adding to it.
    core.queueGeneration.current += 1;
    const currentIndex = await TrackPlayer.getActiveTrackIndex();
    const queue = await TrackPlayer.getQueue();

    if (currentIndex === undefined || queue.length === 0) return;

    const indicesToRemove = queue
      .map((_: Track, i: number) => i)
      .filter((i: number) => i !== currentIndex);
    for (const i of indicesToRemove.reverse()) {
      await TrackPlayer.remove(i);
    }

    setState((prev) => {
      if (!prev.currentTrack) return prev;
      return {
        ...prev,
        queue: [prev.currentTrack],
        originalQueue: [prev.currentTrack],
        queueIndex: 0,
      };
    });
  }, [playerReadyForControl, core, setState]);

  const jumpToIndex = useCallback(
    async (index: number) => {
      // An account switch resets the player and nothing of before may go back
      // in. Captured before the setup wait, checked after every wait and
      // inside each native queue turn right before the change.
      const generation = core.sessionGeneration.current;
      const isStale = () => generation !== core.sessionGeneration.current;
      if (!TrackPlayer || !(await playerReadyForControl()) || isStale()) return;
      if (
        index < 0 ||
        index >= state.queue.length ||
        index === state.queueIndex
      )
        return;

      const targetItem = state.queue[index];
      const targetId = targetItem?.Id;
      if (!targetId) return;

      // `index` is a position on screen; the native queue holds only what has
      // loaded, so look it up by id. Find and skip in one turn: the background
      // load must not put a track in front of it in between.
      const jumped = await editNativeQueue(async () => {
        const nativeQueue = await TrackPlayer.getQueue();
        if (isStale()) return false;
        const nativeIndex = nativeIndexOf(nativeQueue, targetId, index);
        if (nativeIndex >= 0) await TrackPlayer.skip(nativeIndex);
        return nativeIndex >= 0;
      });
      if (isStale()) return;

      if (!jumped) {
        setState((prev) => ({
          ...prev,
          isLoading: true,
          loadingTrackId: targetId,
        }));

        try {
          const preferLocal = preferLocalAudio ?? true;
          const prepared = await prepareTrack(targetItem, preferLocal);
          if (!prepared || isStale()) return;

          const landed = await editNativeQueue(async () => {
            // Read again: the background load may have added it meanwhile.
            const nativeQueue: Track[] = await TrackPlayer.getQueue();
            if (isStale()) return false;
            let nativeIndex = nativeIndexOf(nativeQueue, targetId, index);

            if (nativeIndex < 0) {
              const insertIndex = nativeInsertIndexFor(
                state.queue,
                index,
                nativeQueue,
              );
              core.loadedOutOfOrder.current = true;
              await TrackPlayer.add(prepared.track, insertIndex);
              if (isStale()) return false;
              nativeIndex = insertIndex ?? nativeQueue.length;
            }
            await TrackPlayer.skip(nativeIndex);
            return !isStale();
          });
          if (!landed) return;

          if (prepared.mediaInfo) {
            const mediaInfo = prepared.mediaInfo;
            setState((prev) => ({
              ...prev,
              trackMediaInfoMap: {
                ...prev.trackMediaInfoMap,
                [targetId]: mediaInfo,
              },
            }));
          }
        } finally {
          // Also on a throw, or the row keeps its spinner for good.
          setState((prev) => ({
            ...prev,
            isLoading: false,
            loadingTrackId: null,
          }));
        }
      }

      reportCurrentStopped();

      setState((prev) => {
        const mediaInfo = prev.trackMediaInfoMap[targetId];
        return {
          ...prev,
          queueIndex: index,
          currentTrack: targetItem,
          mediaSource: mediaInfo?.mediaSource ?? null,
          isTranscoding: mediaInfo?.isTranscoding ?? false,
        };
      });
    },
    [
      state.queue,
      state.queueIndex,
      reportCurrentStopped,
      preferLocalAudio,
      prepareTrack,
      playerReadyForControl,
      core,
      setState,
    ],
  );

  return {
    addToQueue,
    playNext,
    removeFromQueue,
    moveInQueue,
    reorderQueue,
    clearQueue,
    jumpToIndex,
  };
}
