import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useCallback } from "react";
import { editNativeQueue } from "@/features/music/nativeQueue";
import { getLocalPath } from "@/providers/AudioStorage";
import { setMusicNormalizationTrack } from "@/services/MusicNormalization";
import { markExpectedError } from "@/utils/errors";
import { getAudioStreamUrl } from "@/utils/jellyfin/audio/getAudioStreamUrl";
import { writeErrorLog } from "@/utils/log";
import {
  addInQueueOrder,
  filterQueueForOffline,
  itemToTrack,
  ticksToSeconds,
} from "./queueState";
import { type Track, TrackPlayer } from "./trackPlayer";
import type {
  MusicPlayerCore,
  PreparedTrack,
  SetMusicState,
  TrackMediaInfo,
} from "./types";

interface Params {
  core: MusicPlayerCore;
  api: Api | null;
  userId: string | undefined;
  preferLocalAudio: boolean | undefined;
  isOffline: boolean;
  setState: SetMusicState;
  ensurePlayerReady: () => Promise<void>;
  reportPlaybackStart: (
    track: BaseItemDto,
    sessionId: string | null,
  ) => Promise<void>;
}

/** Turns items into native tracks and starts a queue: first track now, the rest behind it. */
export function useQueueLoader({
  core,
  api,
  userId,
  preferLocalAudio,
  isOffline,
  setState,
  ensurePlayerReady,
  reportPlaybackStart,
}: Params) {
  // A download plays at once; a stream costs a PlaybackInfo round trip, and an
  // unreachable server falls back to a cached copy if there is one.
  const prepareTrack = useCallback(
    async (
      item: BaseItemDto,
      preferLocal: boolean,
    ): Promise<PreparedTrack | null> => {
      if (!api || !userId || !item.Id) return null;

      const local = (url: string): PreparedTrack => ({
        track: itemToTrack(item, url, api, false),
        sessionId: null,
        mediaSource: null,
        isTranscoding: false,
        mediaInfo: null,
      });

      const cachedUrl = preferLocal ? getLocalPath(item.Id) : null;
      if (cachedUrl) return local(cachedUrl);

      try {
        const result = await getAudioStreamUrl(api, userId, item.Id);
        if (!result) return null;

        return {
          track: itemToTrack(item, result.url, api, false),
          sessionId: result.sessionId,
          mediaSource: result.mediaSource,
          isTranscoding: result.isTranscoding,
          mediaInfo: {
            mediaSource: result.mediaSource,
            isTranscoding: result.isTranscoding,
          },
        };
      } catch (error) {
        console.warn(
          `[MusicPlayer] Failed to prepare track ${item.Id}:`,
          error,
        );
        const fallbackCached = getLocalPath(item.Id);
        return fallbackCached ? local(fallbackCached) : null;
      }
    },
    [api, userId],
  );

  const loadRemainingTracksInBackground = useCallback(
    async (queue: BaseItemDto[], startIndex: number, preferLocal: boolean) => {
      if (!api || !userId || !TrackPlayer) return;

      // One round trip per track, so long-running: an account switch, a new
      // start or a dropped queue ends it. Checked again inside each native
      // queue turn, right before the add: the teardown bumps the generation
      // before it resets the player, so an add that passes is ahead of it.
      const generation = core.sessionGeneration.current;
      const startSequence = core.startSequence.current;
      const queueGeneration = core.queueGeneration.current;
      const isStale = () =>
        generation !== core.sessionGeneration.current ||
        startSequence !== core.startSequence.current ||
        queueGeneration !== core.queueGeneration.current;

      const mediaInfoMap: Record<string, TrackMediaInfo> = {};
      const failedItemIds: string[] = [];

      // Tracks before the start go in at index 0, ahead of the playing one.
      const beforeTracks: { track: Track; index: number }[] = [];
      for (let i = 0; i < startIndex; i++) {
        const item = queue[i];
        if (!item.Id) continue;

        const prepared = await prepareTrack(item, preferLocal);
        if (isStale()) return;
        if (prepared) {
          beforeTracks.push({ track: prepared.track, index: i });
          if (prepared.mediaInfo) {
            mediaInfoMap[item.Id] = prepared.mediaInfo;
          }
        } else {
          failedItemIds.push(item.Id);
        }
      }

      if (beforeTracks.length > 0) {
        const addedTogether = await editNativeQueue(async () => {
          if (isStale() || core.loadedOutOfOrder.current) return false;
          await TrackPlayer.add(
            beforeTracks.map(({ track }) => track),
            0,
          );
          return true;
        });
        if (!addedTogether) {
          for (const { track, index } of beforeTracks) {
            if (isStale()) return;
            await editNativeQueue(() =>
              addInQueueOrder(queue, index, track, isStale),
            );
          }
        }
        if (isStale()) return;
        // The index moves with the inserted tracks, unless a jump moved
        // playback off the start track and set it itself.
        setState((prev) => ({
          ...prev,
          queueIndex:
            prev.currentTrack?.Id === queue[startIndex]?.Id
              ? beforeTracks.length
              : prev.queueIndex,
          trackMediaInfoMap: { ...prev.trackMediaInfoMap, ...mediaInfoMap },
        }));
      }

      for (let i = startIndex + 1; i < queue.length; i++) {
        const item = queue[i];
        if (!item.Id) continue;

        const prepared = await prepareTrack(item, preferLocal);
        if (isStale()) return;
        if (prepared) {
          await editNativeQueue(async () => {
            if (isStale()) return;
            if (core.loadedOutOfOrder.current) {
              await addInQueueOrder(queue, i, prepared.track, isStale);
            } else {
              await TrackPlayer.add(prepared.track);
            }
          });
          if (isStale()) return;
          if (prepared.mediaInfo && item.Id) {
            setState((prev) => ({
              ...prev,
              trackMediaInfoMap: {
                ...prev.trackMediaInfoMap,
                [item.Id!]: prepared.mediaInfo!,
              },
            }));
          }
        } else {
          failedItemIds.push(item.Id);
        }
      }

      // Unavailable tracks leave the app queue too, to match the native one.
      if (failedItemIds.length > 0 && !isStale()) {
        console.log(
          `[MusicPlayer] Removing ${failedItemIds.length} unavailable tracks from queue`,
        );
        setState((prev) => {
          const newQueue = prev.queue.filter(
            (t) => !failedItemIds.includes(t.Id!),
          );
          const newOriginalQueue = prev.originalQueue.filter(
            (t) => !failedItemIds.includes(t.Id!),
          );
          const currentTrackId = prev.currentTrack?.Id;
          const newQueueIndex = currentTrackId
            ? newQueue.findIndex((t) => t.Id === currentTrackId)
            : 0;
          return {
            ...prev,
            queue: newQueue,
            originalQueue: newOriginalQueue,
            queueIndex: newQueueIndex >= 0 ? newQueueIndex : prev.queueIndex,
          };
        });
      }
    },
    [api, userId, prepareTrack, core, setState],
  );

  const loadAndPlayQueue = useCallback(
    async (queue: BaseItemDto[], startIndex: number) => {
      if (!api || !userId || queue.length === 0 || !TrackPlayer) return;

      // An account switch during a round trip must not re-add the old track or
      // report a start to the wrong server; a later start supersedes this one,
      // or both would resume behind the same setup and interleave.
      const generation = core.sessionGeneration.current;
      const startSequence = ++core.startSequence.current;
      const isStale = () =>
        generation !== core.sessionGeneration.current ||
        startSequence !== core.startSequence.current;

      const preferLocal = preferLocalAudio ?? true;

      let finalQueue = queue;
      let finalIndex = startIndex;

      if (isOffline) {
        const filtered = filterQueueForOffline(queue, startIndex);
        finalQueue = filtered.queue;
        finalIndex = filtered.startIndex;

        if (finalQueue.length === 0) {
          console.warn(
            "[MusicPlayer] No downloaded tracks available for offline playback",
          );
          return;
        }
      }

      const targetItem = finalQueue[finalIndex];
      core.loadingStartSeq.current = startSequence;
      setState((prev) => ({
        ...prev,
        isLoading: true,
        loadingTrackId: targetItem?.Id ?? null,
      }));

      // A bail clears only its own spinner: a superseding start shows its own,
      // maybe for the same track.
      const clearOwnLoading = () =>
        setState((prev) =>
          prev.loadingTrackId === (targetItem?.Id ?? null) &&
          core.loadingStartSeq.current === startSequence
            ? { ...prev, isLoading: false, loadingTrackId: null }
            : prev,
        );
      const bailIfStale = () => {
        if (!isStale()) return false;
        clearOwnLoading();
        return true;
      };

      core.phoneStart.current = startSequence;
      try {
        // Before preparing: the starts waiting on setup resume together, and
        // the sequence check keeps only the last.
        await ensurePlayerReady();
        if (bailIfStale()) return;

        const targetTrackResult = await prepareTrack(targetItem, preferLocal);
        if (bailIfStale()) return;

        if (!targetTrackResult) {
          clearOwnLoading();
          return;
        }

        // Reset and play the target alone, in one native queue turn so no
        // other start interleaves between the reset and the add.
        core.loadedOutOfOrder.current = false;
        const played = await editNativeQueue(async () => {
          if (isStale()) return false;
          // The queue before is dropped: its background load stops.
          core.queueGeneration.current += 1;
          await TrackPlayer.reset();
          if (isStale()) return false;
          // Before the first sample: the track change event reaches JS late.
          setMusicNormalizationTrack(targetTrackResult.track);
          await TrackPlayer.add(targetTrackResult.track);
          if (isStale()) return false;
          await TrackPlayer.play();
          if (!isStale()) return true;
          // Superseded during the play (a tap cast to the receiver, say): the
          // phone must not play beside it.
          await TrackPlayer.pause();
          return false;
        });
        if (!played) {
          bailIfStale();
          return;
        }

        setState((prev) => ({
          ...prev,
          queue: finalQueue,
          originalQueue: finalQueue,
          // The target is alone in the native queue for now.
          queueIndex: 0,
          currentTrack: targetItem,
          isLoading: false,
          loadingTrackId: null,
          isPlaying: true,
          streamUrl: targetTrackResult.track.url || null,
          playSessionId: targetTrackResult.sessionId,
          duration: ticksToSeconds(targetItem?.RunTimeTicks),
          mediaSource: targetTrackResult.mediaSource,
          isTranscoding: targetTrackResult.isTranscoding,
          trackMediaInfoMap:
            targetTrackResult.mediaInfo && targetItem.Id
              ? { [targetItem.Id]: targetTrackResult.mediaInfo }
              : {},
        }));

        reportPlaybackStart(targetItem, targetTrackResult.sessionId);

        if (finalQueue.length > 1) {
          loadRemainingTracksInBackground(finalQueue, finalIndex, preferLocal);
        }
      } catch (error) {
        // Android refuses the setup while the app is backgrounded: expected.
        writeErrorLog(
          "Loading music queue failed",
          (error as { code?: string } | null)?.code ===
            "android_cannot_setup_player_in_background"
            ? markExpectedError(error)
            : error,
        );
        setState((prev) => ({
          ...prev,
          isLoading: false,
          loadingTrackId: null,
        }));
      } finally {
        if (core.phoneStart.current === startSequence) {
          core.phoneStart.current = null;
        }
      }
    },
    [
      api,
      userId,
      reportPlaybackStart,
      preferLocalAudio,
      prepareTrack,
      loadRemainingTracksInBackground,
      isOffline,
      ensurePlayerReady,
      core,
      setState,
    ],
  );

  return { prepareTrack, loadRemainingTracksInBackground, loadAndPlayQueue };
}
