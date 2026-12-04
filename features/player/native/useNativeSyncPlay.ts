import type { TFunction } from "i18next";
import { useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";
import {
  buildNativeSyncPlayState,
  type SyncPlayQueueDisplay,
} from "@/features/player/syncPlay";
import { NativeSyncPlayBufferingReporter } from "@/features/player/syncPlayBuffering";
import {
  syncPlayQueuePosterUrl,
  syncPlayQueueSubtitle,
} from "@/features/syncplay/queueDisplay";
import { syncPlayLookupKey } from "@/features/syncplay/queueItems";
import {
  applyNativePlayerSyncPlayCommand,
  cancelNativePlayerSyncPlayCommands,
  dismissNativePlayer,
  isNativePlayerSyncPlayAvailable,
  nativePlayerPause,
  nativePlayerPlay,
  nativePlayerSeekTo,
  nativePlayerShowNotice,
  updateNativePlayerSyncPlay,
} from "@/modules/mpv-player";
import { useSyncPlay } from "@/providers/SyncPlayProvider";
import { useWebSocketContext } from "@/providers/WebSocketProvider";
import type { NativePlayerCore } from "./session";

/** The native player as a SyncPlay group member: its adapter, queue display and notices. */
export const useNativeSyncPlay = (
  core: NativePlayerCore,
  isActive: boolean,
  t: TFunction,
) => {
  const { retainInBackground } = useWebSocketContext();
  const syncPlay = useSyncPlay();
  core.syncRef.current = syncPlay;
  const { syncRef, sessionRef } = core;

  const [bufferingReporter] = useState(
    () =>
      new NativeSyncPlayBufferingReporter((buffering) => {
        if (syncRef.current.enabled) syncRef.current.notifyBuffering(buffering);
      }),
  );
  useEffect(() => () => bufferingReporter.reset(), [bufferingReporter]);

  const [display, setDisplay] = useState<SyncPlayQueueDisplay>({});
  const nativeState = useMemo(
    () => buildNativeSyncPlayState(syncPlay, display, t),
    [syncPlay, display, t],
  );
  core.nativeSyncStateRef.current = nativeState;

  const syncIds = syncPlayLookupKey(syncPlay.playlist);
  useEffect(() => {
    let current = true;
    if (!syncIds) {
      setDisplay({});
      return;
    }
    void syncPlay
      .resolveVideos(syncIds.split(","))
      .then((items) => {
        if (!current) return;
        setDisplay(
          Object.fromEntries(
            items.map((item) => [
              item.Id,
              {
                title: item.Name || "",
                subtitle: syncPlayQueueSubtitle(item),
                imageUrl:
                  syncPlayQueuePosterUrl(core.apiRef.current, item) ||
                  undefined,
              },
            ]),
          ),
        );
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [syncIds, syncPlay.resolveVideos]);

  useEffect(() => {
    if (isActive && syncPlay.enabled && isNativePlayerSyncPlayAvailable())
      return retainInBackground();
  }, [isActive, syncPlay.enabled, retainInBackground]);

  useEffect(() => {
    if (isActive && isNativePlayerSyncPlayAvailable())
      void updateNativePlayerSyncPlay(nativeState).catch(() => {});
  }, [isActive, nativeState]);

  // Dropped from the group, the player sits paused with no state to say why.
  // Only an error that arrives while the player is up.
  const [noticed] = useState<{ error: string | null }>({ error: null });
  useEffect(() => {
    const error = syncPlay.error;
    if (isActive && !syncPlay.enabled && error && error !== noticed.error)
      void nativePlayerShowNotice(error);
    noticed.error = error;
  }, [isActive, syncPlay.enabled, syncPlay.error]);

  useEffect(() => {
    if (!isNativePlayerSyncPlayAvailable()) return;
    let commandId = 0;
    return syncPlay.registerPlayer({
      // mpv releases its file at EOF: a queue restart needs a fresh stream.
      reloadOnQueueRestart: true,
      getState: () => {
        const session = sessionRef.current;
        return {
          itemId: session?.item.Id || null,
          positionTicks: session ? Math.round(session.positionMs * 10_000) : 0,
          isPlaying: session?.isPlaying ?? false,
          isReady: !!session && !session.awaitingLoad && session.isReady,
          isBuffering: session?.isBuffering ?? false,
        };
      },
      pause: async () => {
        await nativePlayerPause();
      },
      resume: async () => {
        await nativePlayerPlay();
      },
      seek: async (ticks) => {
        const session = sessionRef.current;
        if (session) session.positionMs = ticks / 10_000;
        await nativePlayerSeekTo(ticks / 10_000_000);
      },
      stop: async () => {
        ++core.playRequestTokenRef.current;
        await dismissNativePlayer();
      },
      cancelScheduledCommands: () => {
        void cancelNativePlayerSyncPlayCommands().catch(() => {});
      },
      scheduleCommand: async (command, executeAtMs) => {
        if (command.Command === "Stop") ++core.playRequestTokenRef.current;
        if (command.Command === "Stop" && !sessionRef.current) return;
        const applied = await applyNativePlayerSyncPlayCommand({
          commandId: String(++commandId),
          groupId: command.GroupId,
          playlistItemId:
            command.PlaylistItemId ||
            syncRef.current.currentPlaylistItemId ||
            "",
          command: command.Command,
          executeAtMs,
          positionSec: (command.PositionTicks || 0) / 10_000_000,
        });
        if (!applied) throw new Error("Native SyncPlay command canceled");
      },
    });
  }, [syncPlay.registerPlayer]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (
        state !== "background" ||
        !syncRef.current.enabled ||
        // Nobody waits for a member not watching; a lost socket rejoins.
        !syncRef.current.watching ||
        core.nativePipRef.current ||
        // The native lifecycle tells PiP from a stop; AppState gets here first.
        (sessionRef.current && isNativePlayerSyncPlayAvailable())
      )
        return;
      void syncRef.current.suspendGroup().catch(() => {});
      void nativePlayerPause().catch(() => {});
    });
    return () => subscription.remove();
  }, []);

  return bufferingReporter;
};
