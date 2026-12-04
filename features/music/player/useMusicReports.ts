import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getSessionApi } from "@jellyfin/sdk/lib/utils/api";
import { useCallback, useEffect, useRef } from "react";
import { PROGRESS_REPORT_INTERVAL } from "@/constants/Playback";
import {
  toJellyfinRepeatMode,
  toPlaybackOrder,
} from "@/utils/jellyfin/playbackModes";
import type { MusicPlayerCore, MusicPlayerState } from "./types";

interface Params {
  core: MusicPlayerCore;
  api: Api | null;
  userId: string | undefined;
  state: MusicPlayerState;
}

// Report failures are swallowed: the next heartbeat or stop tells the server again.
export function useMusicReports({ core, api, userId, state }: Params) {
  // The server knows only the modes a report told it, and remotes show that.
  // Through a ref so a report from an older callback carries the current modes.
  const playbackModes = {
    RepeatMode: toJellyfinRepeatMode(state.repeatMode),
    PlaybackOrder: toPlaybackOrder(state.shuffleEnabled),
  };
  const playbackModesRef = useRef(playbackModes);
  playbackModesRef.current = playbackModes;
  const lastReportRef = useRef(0);

  const reportPlaybackStart = useCallback(
    async (
      track: BaseItemDto,
      sessionId: string | null,
      // A resume starts mid-track; without it the server shows 0 until the next heartbeat.
      positionSeconds?: number,
    ) => {
      if (!api || !userId || !track.Id) return;
      // A downloaded track opens a session too, without a play session id.
      core.phoneSessionOpen.current = true;

      try {
        await getSessionApi(api).reportPlaybackStart({
          playbackStartInfo: {
            ItemId: track.Id,
            PlaySessionId: sessionId || undefined,
            ...(positionSeconds
              ? { PositionTicks: Math.floor(positionSeconds * 10_000_000) }
              : {}),
            CanSeek: true,
            IsPaused: false,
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

  // A repeat or shuffle change is reported at once, whoever made it, or the
  // remote that sent it shows the old state until the next heartbeat. Only in
  // an open phone session: a restored queue or one on the receiver has none,
  // and a report would make the server list a session that is not there.
  useEffect(() => {
    if (!core.phoneSessionOpen.current || !core.hasLiveTrack.current) return;
    sendPlaybackProgressRef.current();
  }, [state.repeatMode, state.shuffleEnabled, core]);

  // A pause or play too (the lock screen pauses the native player itself): a
  // paused track counts no heartbeat seconds, so the server would show it
  // playing. Within one play session only: a start reports itself.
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

      try {
        await getSessionApi(api).reportPlaybackStopped({
          playbackStopInfo: {
            ItemId: track.Id,
            PlaySessionId: sessionId || undefined,
            PositionTicks: Math.floor(positionTicks),
          },
        });
      } catch {}
    },
    [api, userId],
  );

  /**
   * Reports the current track stopped, if it streams in a play session. With
   * `endsSession` the phone's session ends too: a pause after it is not its.
   */
  const reportCurrentStopped = useCallback(
    (endsSession = false) => {
      if (!state.currentTrack || !state.playSessionId) return;
      if (endsSession) core.phoneSessionOpen.current = false;
      reportPlaybackStopped(
        state.currentTrack,
        core.progress.current * 10000000,
        state.playSessionId,
      );
    },
    [state.currentTrack, state.playSessionId, reportPlaybackStopped, core],
  );

  return {
    reportPlaybackStart,
    reportPlaybackProgress,
    reportPlaybackStopped,
    reportCurrentStopped,
  };
}
