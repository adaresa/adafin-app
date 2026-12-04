import {
  PlaybackOrder,
  type PlaybackProgressInfo,
  RepeatMode,
} from "@jellyfin/sdk/lib/generated-client";
import { getSessionApi } from "@jellyfin/sdk/lib/utils/api";
import { closeLiveStream } from "@/utils/jellyfin/media/closeLiveStream";
import { writeToLog } from "@/utils/log";
import { msToTicks } from "@/utils/time";
import type { NativePlayerCore, NativeSession } from "./session";

/** The server's reports for a native session, in order, through the core's queue. */
export const buildProgressInfo = (
  core: NativePlayerCore,
  session: NativeSession,
): PlaybackProgressInfo => {
  const sync = core.syncRef.current;
  return {
    ItemId: session.item.Id!,
    // Live selections; 0 is a track, -1 is off.
    AudioStreamIndex: session.currentAudioIndex,
    SubtitleStreamIndex: session.currentSubtitleIndex,
    MediaSourceId: session.mediaSourceId,
    PositionTicks: msToTicks(session.positionMs),
    IsPaused: !session.isPlaying,
    PlayMethod: session.playMethod,
    PlaySessionId: session.stream.sessionId,
    IsMuted: session.isMuted,
    CanSeek: true,
    RepeatMode: sync.enabled ? sync.repeatMode : RepeatMode.RepeatNone,
    PlaybackOrder:
      sync.enabled && sync.shuffleMode === "Shuffle"
        ? PlaybackOrder.Shuffle
        : PlaybackOrder.Default,
  };
};

const logFailure = (what: string) => (error: unknown) =>
  writeToLog(
    "ERROR",
    `NativePlayer ${what} failed`,
    error instanceof Error ? error.message : String(error),
  );

export const reportPlaybackStart = (
  core: NativePlayerCore,
  session: NativeSession,
) => {
  const api = core.apiRef.current;
  // Connectivity, not the offline flag: a download played online still reports.
  if (!api || !core.isConnectedRef.current) return;
  const info = {
    ...buildProgressInfo(core, session),
    // Autoplay, not "paused at 0:00".
    IsPaused: core.syncRef.current.enabled,
    PositionTicks: session.startTicks,
  };
  const playstate = getSessionApi(api);
  core.reportQueue
    .enqueue(session, "start", info, (playbackStartInfo, signal) =>
      playstate.reportPlaybackStart({ playbackStartInfo }, { signal }),
    )
    .catch(logFailure("reportPlaybackStart"));
};

export const reportProgress = (
  core: NativePlayerCore,
  session: NativeSession,
  info: PlaybackProgressInfo,
  final = false,
) => {
  // Saved locally at once: a download's resume point must not wait for the server.
  core.saveLocalProgressRef.current(info);
  return core.reportQueue.enqueue(
    session,
    final ? "final-progress" : "progress",
    info,
    core.reportRemoteProgressRef.current,
  );
};

/**
 * Gives the session's live stream reference back, once per negotiation: a
 * swap, its failure and the teardown can all get here, and the server counts
 * one reference per negotiation on a shared stream.
 */
export const releaseLiveStream = (
  core: NativePlayerCore,
  session: Pick<NativeSession, "stream" | "offline"> & {
    liveStreamReleased?: boolean;
  },
) => {
  const liveStreamId = session.stream.mediaSource?.LiveStreamId;
  const api = core.apiRef.current;
  if (!liveStreamId || !api || session.offline) return;
  if (session.liveStreamReleased) return;
  session.liveStreamReleased = true;
  closeLiveStream(api, liveStreamId).catch(() => {});
};

export const reportPlaybackStopped = async (
  core: NativePlayerCore,
  session: NativeSession,
  positionTicks?: number,
) => {
  core.reportQueue.closeSession(session);
  const api = core.apiRef.current;
  if (!session.item.Id || !api || !core.isConnectedRef.current) return;
  if (!session.committed) return;
  // Dismissal and a stream swap can both close the same session.
  const stopKey = session.stream.sessionId || session.item.Id;
  if (session.reportedStopKey === stopKey) return;
  session.reportedStopKey = stopKey;
  const info = {
    ItemId: session.item.Id,
    MediaSourceId: session.mediaSourceId,
    PositionTicks: positionTicks ?? msToTicks(session.positionMs),
    PlaySessionId: session.stream.sessionId || undefined,
    // No LiveStreamId: releaseLiveStream gives it back. Named here it would
    // be released twice, cutting a shared channel stream from under others.
  };
  const playstate = getSessionApi(api);
  try {
    await core.reportQueue.enqueue(
      session,
      "stop",
      info,
      (playbackStopInfo, signal) =>
        playstate.reportPlaybackStopped({ playbackStopInfo }, { signal }),
    );
  } catch (error) {
    // Un-marked so a later teardown path can retry.
    if (session.reportedStopKey === stopKey) session.reportedStopKey = null;
    logFailure("reportPlaybackStopped")(error);
  }
};
