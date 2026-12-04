import { router } from "expo-router";
import {
  type PlayRequest,
  toDirectPlayerQuery,
} from "@/features/player/playRequest";
import {
  dismissNativePlayer,
  isNativePlayerPresented,
  nativePlayerPause,
  nativePlayerPlay,
  nativePlayerSeekTo,
  nativePlayerToggleMute,
} from "@/modules/mpv-player";
import { isNativeChromeActive } from "@/utils/atoms/settings";
import { resetStillWatchingSession } from "@/utils/stillWatching";
import { ticksToSeconds } from "@/utils/time";
import { playAdjacentItem, presentFromRequest } from "./lifecycle";
import type { NativePlayerCore } from "./session";
import { handleAudioSelection, handleSubtitleSelection } from "./tracks";

/** Jellyfin's remote control (the WebSocket) driving the native player. */

export const openDirectPlayer = (req: PlayRequest) =>
  router.push(
    `/(auth)/player/direct-player?${toDirectPlayerQuery(req)}` as any,
  );

/**
 * A server "Play": the player the play button would pick, falling back to the
 * JS route when the native one declines.
 */
export const handleRemotePlay = (core: NativePlayerCore, req: PlayRequest) => {
  const sync = core.syncRef.current;
  if (sync.enabled && !req.offline) {
    void sync
      .playItems([req.itemId], 0, req.playbackPositionTicks || 0)
      .catch(() => {});
    return;
  }
  // Chosen from another client: a new session.
  resetStillWatchingSession();
  void (async () => {
    const useNative = isNativeChromeActive(core.settingsRef.current);
    const presented = useNative && (await presentFromRequest(core, req));
    // Never stack the JS route under a native player still up.
    if (!presented && !isNativePlayerPresented()) openDirectPlayer(req);
  })();
};

const handleSyncPlayCommand = (
  core: NativePlayerCore,
  command: string,
  args: Record<string, any> | undefined,
  isPlaying: boolean,
) => {
  const sync = core.syncRef.current;
  const run = (request: Promise<unknown>) => void request.catch(() => {});
  switch (command) {
    case "PlayPause":
      run(isPlaying ? sync.requestPause() : sync.requestUnpause());
      return true;
    case "Pause":
      run(sync.requestPause());
      return true;
    case "Unpause":
      run(sync.requestUnpause());
      return true;
    case "Stop":
      run(sync.requestStop());
      return true;
    case "Seek": {
      const ticks = Number(args?.SeekPositionTicks);
      if (Number.isFinite(ticks)) run(sync.requestSeek(ticks));
      return true;
    }
    case "NextTrack":
      run(sync.requestNext());
      return true;
    case "PreviousTrack":
      run(sync.requestPrevious());
      return true;
  }
  return false;
};

/** A GeneralCommand or Playstate command, while a native session is up. */
export const handleRemoteCommand = (
  core: NativePlayerCore,
  command: string | undefined,
  args?: Record<string, any>,
) => {
  const session = core.sessionRef.current;
  if (!command || !session) return;
  if (
    core.syncRef.current.enabled &&
    handleSyncPlayCommand(core, command, args, session.isPlaying)
  ) {
    return;
  }
  const index = Number(args?.Index);
  switch (command) {
    case "PlayPause":
      void (session.isPlaying ? nativePlayerPause() : nativePlayerPlay());
      break;
    case "Pause":
      void nativePlayerPause();
      break;
    case "Unpause":
      void nativePlayerPlay();
      break;
    case "Stop":
      void dismissNativePlayer();
      break;
    case "ToggleMute":
      // The player's mute, not the device's: leaving muted must not strand
      // the device at zero.
      void nativePlayerToggleMute();
      break;
    case "Seek": {
      const ticks = Number(args?.SeekPositionTicks);
      if (Number.isFinite(ticks))
        void nativePlayerSeekTo(ticksToSeconds(ticks));
      break;
    }
    case "SetAudioStreamIndex":
      if (Number.isFinite(index)) {
        void handleAudioSelection(
          core,
          session,
          index,
          session.positionMs / 1000,
        );
      }
      break;
    case "SetSubtitleStreamIndex":
      if (Number.isFinite(index)) {
        void handleSubtitleSelection(
          core,
          session,
          index,
          session.positionMs / 1000,
        );
      }
      break;
    // Chosen from another client: new sessions.
    case "NextTrack":
    case "PreviousTrack": {
      const target =
        command === "NextTrack"
          ? core.nextItemRef.current
          : core.previousItemRef.current;
      if (!target) break;
      resetStillWatchingSession();
      void playAdjacentItem(core, session, target);
      break;
    }
  }
};
