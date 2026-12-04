import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getSessionApi } from "@jellyfin/sdk/lib/utils/api";
import { useCallback, useEffect, useRef } from "react";
import { PROGRESS_REPORT_INTERVAL } from "@/constants/Playback";
import {
  toJellyfinRepeatMode,
  toPlaybackOrder,
} from "@/utils/jellyfin/playbackModes";
import type { MusicEnv } from "./types";

// Report failures are swallowed: the next heartbeat or stop tells the server again.
export function useMusicReports({ core, api, userId, state }: MusicEnv) {
  // A ref, so a report from an older callback carries the current modes.
  const playbackModes = {
    RepeatMode: toJellyfinRepeatMode(state.repeatMode),
    PlaybackOrder: toPlaybackOrder(state.shuffleEnabled),
  };
  const playbackModesRef = useRef(playbackModes);
  playbackModesRef.current = playbackModes;
  const lastReportRef = useRef(0);
  // The track the server shows the phone playing: a start names it, its stop clears it.
  // A track change names it before its start goes out (`started` false).
  const liveRef = useRef<{
    track: BaseItemDto;
    sessionId: string | null;
    started: boolean;
  } | null>(null);
  // Where the native player left a track; the polled position may already be the next one's.
  const leftAtRef = useRef<{ id: string; seconds: number } | null>(null);
  // Read when a late start goes out: a pause may have come during the wait.
  const isPlayingRef = useRef(state.isPlaying);
  isPlayingRef.current = state.isPlaying;
  // A start sent before the stop's answer can reach the server first, and the stop clears it.
  const stopSentRef = useRef<Promise<void>>(Promise.resolve());

  const reportPlaybackStart = useCallback(
    async (
      track: BaseItemDto,
      sessionId: string | null,
      // A resume starts mid-track; without it the server shows 0 until the next heartbeat.
      positionSeconds?: number,
      isPaused = false,
    ) => {
      if (!api || !userId || !track.Id) return;
      core.phoneSessionOpen.current = true;
      liveRef.current = { track, sessionId, started: true };

      try {
        await getSessionApi(api).reportPlaybackStart({
          playbackStartInfo: {
            ItemId: track.Id,
            PlaySessionId: sessionId || undefined,
            ...(positionSeconds
              ? { PositionTicks: Math.floor(positionSeconds * 10_000_000) }
              : {}),
            CanSeek: true,
            IsPaused: isPaused,
            IsMuted: false,
            VolumeLevel: 100,
            PlayMethod: "DirectStream",
            ...playbackModesRef.current,
          },
        });
      } catch {}
    },
    [api, userId, core],
  );

  const sendPlaybackProgress = useCallback(async () => {
    if (!api || !userId || !state.currentTrack?.Id) return;

    try {
      await getSessionApi(api).reportPlaybackProgress({
        playbackProgressInfo: {
          ItemId: state.currentTrack.Id,
          PlaySessionId: state.playSessionId || undefined,
          PositionTicks: Math.floor(state.progress * 10000000),
          CanSeek: true,
          IsPaused: !state.isPlaying,
          IsMuted: false,
          VolumeLevel: 100,
          PlayMethod: "DirectStream",
          ...playbackModesRef.current,
        },
      });
    } catch {}
  }, [
    api,
    userId,
    state.currentTrack?.Id,
    state.playSessionId,
    state.progress,
    state.isPlaying,
  ]);

  // The heartbeat. Its throttle counts heartbeats only: a mode or play change
  // reported in between must not push the next one back.
  const reportPlaybackProgress = useCallback(async () => {
    const now = Date.now();
    if (now - lastReportRef.current < PROGRESS_REPORT_INTERVAL) return;
    lastReportRef.current = now;
    await sendPlaybackProgress();
  }, [sendPlaybackProgress]);

  const sendPlaybackProgressRef = useRef(sendPlaybackProgress);
  sendPlaybackProgressRef.current = sendPlaybackProgress;
  core.hasLiveTrack.current = !!state.currentTrack && !!state.streamUrl;

  // Repeat/shuffle changes and pause/play edges are reported at once, and only
  // in an open phone session: otherwise the server lists one that is not there.
  useEffect(() => {
    if (!core.phoneSessionOpen.current || !core.hasLiveTrack.current) return;
    sendPlaybackProgressRef.current();
  }, [state.repeatMode, state.shuffleEnabled, core]);

  // Within one play session: a start reports itself.
  const playEdgeRef = useRef({
    isPlaying: state.isPlaying,
    playSessionId: state.playSessionId,
  });
  useEffect(() => {
    const previous = playEdgeRef.current;
    playEdgeRef.current = {
      isPlaying: state.isPlaying,
      playSessionId: state.playSessionId,
    };
    if (!core.phoneSessionOpen.current || !core.hasLiveTrack.current) return;
    if (previous.playSessionId !== state.playSessionId) return;
    if (previous.isPlaying === state.isPlaying) return;
    sendPlaybackProgressRef.current();
  }, [state.isPlaying, state.playSessionId, core]);

  const reportPlaybackStopped = useCallback(
    async (
      track: BaseItemDto,
      positionTicks: number,
      sessionId: string | null,
    ) => {
      if (!api || !userId || !track.Id) return;
      if (liveRef.current?.track.Id === track.Id) liveRef.current = null;

      const sent = getSessionApi(api)
        .reportPlaybackStopped({
          playbackStopInfo: {
            ItemId: track.Id,
            PlaySessionId: sessionId || undefined,
            PositionTicks: Math.floor(positionTicks),
          },
        })
        .then(
          () => {},
          () => {},
        );
      stopSentRef.current = sent;
      await sent;
    },
    [api, userId],
  );

  /** The current track stopped; `endsSession` closes the phone's session too. */
  const reportCurrentStopped = useCallback(
    (endsSession = false) => {
      if (!state.currentTrack || !state.playSessionId) return;
      if (endsSession) core.phoneSessionOpen.current = false;
      const live = liveRef.current;
      if (live && live.track.Id !== state.currentTrack.Id) {
        // A track change got there first and stopped this track. Within the
        // queue the next change stops the live one; an end of the session must.
        if (!endsSession) return;
        liveRef.current = null;
        if (live.started) {
          reportPlaybackStopped(
            live.track,
            core.progress.current * 10000000,
            live.sessionId,
          );
        }
        return;
      }
      reportPlaybackStopped(
        state.currentTrack,
        core.progress.current * 10000000,
        state.playSessionId,
      );
    },
    [state.currentTrack, state.playSessionId, reportPlaybackStopped, core],
  );

  /**
   * The native player moved to `track`: at a track's end, from the lock screen,
   * or after a skip that reported its own stop. The server hears a stop for the
   * track it still shows and a start for this one, from 0.
   */
  const reportTrackChanged = useCallback(
    (track: BaseItemDto) => {
      // A new queue reports its own start.
      if (!core.phoneSessionOpen.current || core.phoneStart.current !== null) {
        return;
      }
      const live = liveRef.current;
      if (live?.track.Id === track.Id) return;
      if (live) {
        const left = leftAtRef.current;
        const seconds =
          left && left.id === live.track.Id
            ? left.seconds
            : core.progress.current;
        reportPlaybackStopped(live.track, seconds * 10000000, live.sessionId);
      }
      // Named at once, so a second sync of this change starts nothing more.
      const next = { track, sessionId: state.playSessionId, started: false };
      liveRef.current = next;
      void stopSentRef.current.then(() => {
        // A stop or another change came first.
        if (liveRef.current !== next || !core.phoneSessionOpen.current) return;
        reportPlaybackStart(
          track,
          next.sessionId,
          undefined,
          !isPlayingRef.current,
        );
      });
    },
    [state.playSessionId, reportPlaybackStart, reportPlaybackStopped, core],
  );

  const trackLeftAt = useCallback((id: string, seconds: number) => {
    leftAtRef.current = { id, seconds };
  }, []);

  return {
    reportPlaybackStart,
    reportTrackChanged,
    trackLeftAt,
    reportPlaybackProgress,
    reportPlaybackStopped,
    reportCurrentStopped,
  };
}

export type Reports = ReturnType<typeof useMusicReports>;
