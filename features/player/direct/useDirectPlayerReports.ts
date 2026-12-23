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

// Positions go through resolveSessionPositionTicks: a report at 0 clears the resume point.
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
  livePositionStreamRef: MutableRefObject<DirectStream | null>;
  playbackManager: ReturnType<typeof usePlaybackManager>;
  isPlaying: boolean;
  isPlayingRef: MutableRefObject<boolean>;
  isPlaybackStoppedRef: MutableRefObject<boolean>;
  hasPlaybackStarted: boolean;
  currentAudioIndex: number | undefined;
  currentSubtitleIndex: number;
  isMuted: boolean;
}) => {
  const api = useAtomValue(apiAtom);
  const { isConnected } = useNetworkStatus();

  // A ref: the route's position changes as it plays and would fire the reports.
  const startTicksRef = useRef(startTicks);
  useEffect(() => {
    startTicksRef.current = startTicks;
  }, [startTicks]);
  // Read: a network flap must not send a second start.
  const isConnectedRef = useRef(isConnected);
  useEffect(() => {
    isConnectedRef.current = isConnected;
  }, [isConnected]);
  // usePlaybackManager returns a new object each render; a handler would keep a stale api.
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
      // Nobody chose one: the server did, and a remote shows which.
      AudioStreamIndex:
        currentAudioIndex ??
        stream.mediaSource?.DefaultAudioStreamIndex ??
        undefined,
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
    // Not the offline flag: a download played online reports.
    if (!stream || !api || !isConnectedRef.current) return;
    const info = currentPlayStateInfo();
    if (!info) return;
    getSessionApi(api)
      .reportPlaybackStart({
        playbackStartInfo: {
          ...info,
          IsPaused: false,
          PositionTicks: startTicks,
        },
      })
      .catch(logFailure("reportPlaybackStart"));
  }, [stream, api]);

  const reportedStopKeyRef = useRef<string | null>(null);
  const reportPlaybackStopped = useCallback(async () => {
    if (!item?.Id || !stream) return;
    const stopKey = stream.sessionId || item.Id;
    if (reportedStopKeyRef.current === stopKey) return;
    const positionTicks = getSessionPositionTicks();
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

  // The route's itemId is listed so it runs in the switch's commit, before the position resets.
  useEffect(
    () => () => {
      reportPlaybackStoppedRef.current();
    },
    [itemId, item?.Id, stream?.sessionId, mediaSourceId],
  );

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
