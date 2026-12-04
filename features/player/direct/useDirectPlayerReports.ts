import {
  type BaseItemDto,
  PlaybackOrder,
  type PlaybackProgressInfo,
  RepeatMode,
} from "@jellyfin/sdk/lib/generated-client";
import { getSessionApi } from "@jellyfin/sdk/lib/utils/api";
import { useAtomValue } from "jotai";
import { type MutableRefObject, useCallback, useEffect, useRef } from "react";
import type { SharedValue } from "react-native-reanimated";
import { NativePlaybackReportQueue } from "@/features/player/playbackReportQueue";
import { resolveSessionPositionTicks } from "@/features/player/sessionPosition";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import type { usePlaybackManager } from "@/hooks/usePlaybackManager";
import { apiAtom } from "@/providers/JellyfinProvider";
import { getPlayMethod } from "@/utils/jellyfin/playMethod";
import { writeToLog } from "@/utils/log";
import type { DirectStream } from "./useDirectPlayerMedia";

const logFailure = (what: string) => (error: unknown) =>
  writeToLog(
    "ERROR",
    `${what} failed`,
    error instanceof Error ? error.message : String(error),
  );

/**
 * The JS player's server reports: start, progress, stop, in order through one
 * queue per stream. Every report reads its position through
 * `resolveSessionPositionTicks`: a report at 0 clears the resume point.
 */
export const useDirectPlayerReports = ({
  item,
  itemId,
  stream,
  mediaSourceId,
  offline,
  startTicks,
  progress,
  livePositionStreamRef,
  playbackManager,
  isPlaying,
  isPlayingRef,
  isPlaybackStoppedRef,
  hasPlaybackStarted,
  currentAudioIndex,
  currentSubtitleIndex,
  isMuted,
}: {
  item: BaseItemDto | null;
  itemId: string;
  stream: DirectStream | null;
  mediaSourceId: string;
  offline: boolean;
  startTicks: number;
  progress: SharedValue<number>;
  /** The stream the engine has reported a position from. */
  livePositionStreamRef: MutableRefObject<DirectStream | null>;
  playbackManager: ReturnType<typeof usePlaybackManager>;
  isPlaying: boolean;
  /** Already current when a report is built; the state lags a render. */
  isPlayingRef: MutableRefObject<boolean>;
  isPlaybackStoppedRef: MutableRefObject<boolean>;
  hasPlaybackStarted: boolean;
  currentAudioIndex: number | undefined;
  currentSubtitleIndex: number;
  isMuted: boolean;
}) => {
  const api = useAtomValue(apiAtom);
  const { isConnected } = useNetworkStatus();

  // Read, not depended on: the position is rewritten into the route as it
  // plays, and a builder changing identity would fire the reports.
  const startTicksRef = useRef(startTicks);
  useEffect(() => {
    startTicksRef.current = startTicks;
  }, [startTicks]);
  // Read: a network flap must not send a second start.
  const isConnectedRef = useRef(isConnected);
  useEffect(() => {
    isConnectedRef.current = isConnected;
  }, [isConnected]);
  // usePlaybackManager returns a new object each render: its reporters are
  // mirrored, or a handler would keep a stale api for the rest of playback.
  const reportRemoteProgressRef = useRef(
    playbackManager.reportRemotePlaybackProgress,
  );
  const saveLocalProgressRef = useRef(
    playbackManager.saveLocalPlaybackProgress,
  );
  useEffect(() => {
    reportRemoteProgressRef.current =
      playbackManager.reportRemotePlaybackProgress;
    saveLocalProgressRef.current = playbackManager.saveLocalPlaybackProgress;
  });

  // The queue tells sessions apart by stream object; once a stop closed one,
  // later progress for it is dropped.
  const reportQueue = useRef(new NativePlaybackReportQueue()).current;

  const hasLivePosition = useCallback(
    () => !!stream && livePositionStreamRef.current === stream,
    [stream],
  );
  const getSessionPositionTicks = useCallback(
    () =>
      resolveSessionPositionTicks({
        hasLivePosition: hasLivePosition(),
        positionMs: progress.get(),
        startTicks: startTicksRef.current,
      }),
    [hasLivePosition, progress],
  );

  /** Saves progress to a download at once, and queues it for the server. */
  const reportProgress = useCallback(
    (session: DirectStream, info: PlaybackProgressInfo) => {
      saveLocalProgressRef.current(info);
      reportQueue
        .enqueue(session, "progress", info, (snapshot, signal) =>
          reportRemoteProgressRef.current(snapshot, signal),
        )
        .catch(() => {});
    },
    [reportQueue],
  );

  const currentPlayStateInfo = useCallback(():
    | PlaybackProgressInfo
    | undefined => {
    if (!stream || !item?.Id) return;
    return {
      ItemId: item.Id,
      // Live selections; 0 is a track, -1 is off.
      AudioStreamIndex: currentAudioIndex,
      SubtitleStreamIndex: currentSubtitleIndex,
      MediaSourceId: mediaSourceId,
      PositionTicks: getSessionPositionTicks(),
      IsPaused: !isPlayingRef.current,
      PlayMethod: getPlayMethod(stream, offline),
      PlaySessionId: stream.sessionId,
      IsMuted: isMuted,
      CanSeek: true,
      RepeatMode: RepeatMode.RepeatNone,
      PlaybackOrder: PlaybackOrder.Default,
    };
  }, [
    stream,
    item?.Id,
    currentAudioIndex,
    currentSubtitleIndex,
    mediaSourceId,
    getSessionPositionTicks,
    isMuted,
    offline,
  ]);

  useEffect(() => {
    // Connectivity, not the offline flag: a download played online reports.
    if (!stream || !api || !isConnectedRef.current) return;
    const info = currentPlayStateInfo();
    if (!info) return;
    getSessionApi(api)
      .reportPlaybackStart({
        playbackStartInfo: {
          ...info,
          // The source autoplays: not "paused at 0:00" before the first frame.
          IsPaused: false,
          PositionTicks: startTicks,
        },
      })
      .catch(logFailure("reportPlaybackStart"));
  }, [stream, api]);

  // Per session, since the page survives an in-place switch; a download has
  // no PlaySessionId, so its item id.
  const reportedStopKeyRef = useRef<string | null>(null);
  const reportPlaybackStopped = useCallback(async () => {
    if (!item?.Id || !stream) return;
    const stopKey = stream.sessionId || item.Id;
    if (reportedStopKeyRef.current === stopKey) return;
    const positionTicks = getSessionPositionTicks();
    // A download keeps where it was left even offline: that is what syncs back.
    saveLocalProgressRef.current({
      ItemId: item.Id,
      PositionTicks: positionTicks,
    });
    if (!api || !isConnected) return;
    reportedStopKeyRef.current = stopKey;
    const playbackStopInfo = {
      ItemId: item.Id,
      MediaSourceId: mediaSourceId,
      PositionTicks: positionTicks,
      PlaySessionId: stream.sessionId || undefined,
      // No LiveStreamId: see the live stream release in useDirectPlayerMedia.
    };
    try {
      await reportQueue.enqueue(
        stream,
        "stop",
        playbackStopInfo,
        (info, signal) =>
          getSessionApi(api).reportPlaybackStopped(
            { playbackStopInfo: info },
            { signal },
          ),
      );
    } catch (error) {
      // Un-marked so a later teardown can retry.
      if (reportedStopKeyRef.current === stopKey)
        reportedStopKeyRef.current = null;
      logFailure("reportPlaybackStopped")(error);
    }
  }, [
    api,
    item,
    mediaSourceId,
    stream,
    getSessionPositionTicks,
    isConnected,
    reportQueue,
  ]);

  const reportPlaybackStoppedRef = useRef(reportPlaybackStopped);
  useEffect(() => {
    reportPlaybackStoppedRef.current = reportPlaybackStopped;
  }, [reportPlaybackStopped]);

  // A stop on a real source switch or unmount. The route's itemId is listed
  // so it runs in the switch's own commit, before the position resets.
  useEffect(
    () => () => {
      reportPlaybackStoppedRef.current();
    },
    [itemId, item?.Id, stream?.sessionId, mediaSourceId],
  );

  // A pause or resume reports at once. isPlaying is the trigger: the builder
  // reads the play state through a ref.
  useEffect(() => {
    if (!item?.Id || !stream || !hasPlaybackStarted) return;
    // Destroying the player emits a last pause, after the stop.
    if (isPlaybackStoppedRef.current) return;
    const info = currentPlayStateInfo();
    if (info) reportProgress(stream, info);
  }, [
    currentPlayStateInfo,
    isPlaying,
    item?.Id,
    stream,
    hasPlaybackStarted,
    reportProgress,
  ]);

  return {
    hasLivePosition,
    getSessionPositionTicks,
    startTicksRef,
    currentPlayStateInfo,
    reportProgress,
    reportPlaybackStopped,
  };
};
