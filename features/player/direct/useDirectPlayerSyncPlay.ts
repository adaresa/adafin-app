import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import {
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner-native";
import type { PlayRequest } from "@/features/player/playRequest";
import { dispatchNativeSyncPlayAction } from "@/features/player/syncPlay";
import { NativeSyncPlayBufferingReporter } from "@/features/player/syncPlayBuffering";
import { followsGroupsInJsPlayer } from "@/features/syncplay/availability";
import {
  groupPlayerOpened,
  isGroupPlayerOpen,
} from "@/features/syncplay/groupPlayer";
import useRouter from "@/hooks/useAppRouter";
import { useHaptic } from "@/hooks/useHaptic";
import { usePlayMedia } from "@/hooks/usePlayMedia";
import type {
  MpvOnPlaybackStateChangePayload,
  MpvPlayerViewRef,
} from "@/modules";
import type { NativePlayerSyncPlayAction } from "@/modules/mpv-player";
import { useSyncPlay } from "@/providers/SyncPlayProvider";
import { useWebSocketContext } from "@/providers/WebSocketProvider";
import { isLiveTvItem } from "@/utils/jellyfin/media/isLiveTvItem";
import { msToTicks } from "@/utils/time";
import type { DirectStream } from "./useDirectPlayerMedia";

/** What the controls do in a group: each one asks for everybody. */
export interface PlayerGroup {
  /** What it waits for and its name: why a video stopped here that nobody here stopped. */
  status?: string;
  hasNext: boolean;
  next: () => void;
  previous: () => void;
  playItem: (item: BaseItemDto) => void;
  /** Puts the group's video in the player that is open. False when that takes a new one. */
  openHere: (req: PlayRequest) => boolean;
}

/**
 * The phone's player in a SyncPlay group. Its controls send requests; the server answers with
 * commands, which the view runs on time by itself (EmbeddedSyncPlay.kt).
 */
export const useDirectPlayerSyncPlay = ({
  videoRef,
  item,
  itemId: routeItemId,
  stream,
  offline,
  startTicks,
  isPlayingRef,
  close,
}: {
  videoRef: RefObject<MpvPlayerViewRef | null>;
  item: BaseItemDto | null;
  itemId: string;
  stream: DirectStream | null;
  offline: boolean;
  startTicks: number;
  isPlayingRef: RefObject<boolean>;
  close: () => void;
}) => {
  const { t } = useTranslation();
  const router = useRouter();
  const sync = useSyncPlay();
  const syncRef = useRef(sync);
  syncRef.current = sync;
  const closeRef = useRef(close);
  closeRef.current = close;
  const { retainInBackground } = useWebSocketContext();
  const lightHapticFeedback = useHaptic("light");
  const playMedia = usePlayMedia();

  const canFollow = followsGroupsInJsPlayer && !offline && !isLiveTvItem(item);
  const inGroup = canFollow && sync.enabled;

  // Written before each report: the group asks for the state at once.
  const engineRef = useRef({
    ready: false,
    buffering: true,
    playing: false,
    positionTicks: startTicks,
  });
  const [reporter] = useState(
    () =>
      new NativeSyncPlayBufferingReporter((buffering) => {
        if (syncRef.current.enabled) syncRef.current.notifyBuffering(buffering);
      }),
  );

  const itemId = item?.Id;
  const startTicksRef = useRef(startTicks);
  startTicksRef.current = startTicks;
  // By stream: another quality is another decoder, which has to say that it is ready.
  useEffect(() => {
    if (!canFollow || !stream || !itemId) return;
    engineRef.current = {
      ready: false,
      buffering: true,
      playing: false,
      positionTicks: startTicksRef.current,
    };
    let commandId = 0;
    const unregister = syncRef.current.registerPlayer({
      // mpv releases its file at the end: a queue that starts over needs a fresh stream.
      reloadOnQueueRestart: true,
      getState: () => {
        const engine = engineRef.current;
        return {
          itemId,
          positionTicks: Math.round(engine.positionTicks),
          isPlaying: engine.playing,
          isReady: engine.ready,
          isBuffering: engine.buffering,
        };
      },
      pause: async () => {
        await videoRef.current?.pause();
      },
      resume: async () => {
        await videoRef.current?.play();
      },
      seek: async (ticks) => {
        engineRef.current.positionTicks = ticks;
        await videoRef.current?.seekTo(ticks / 10_000_000);
      },
      stop: () => closeForGroup(),
      cancelScheduledCommands: () => {
        void videoRef.current?.cancelSyncPlayCommands?.().catch(() => {});
      },
      scheduleCommand: async (command, executeAtMs) => {
        const applied = await videoRef.current?.applySyncPlayCommand?.({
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
        if (command.Command === "Stop") return closeForGroup();
        if (!applied) throw new Error("SyncPlay command canceled");
      },
    });
    return () => {
      reporter.reset();
      unregister();
    };
  }, [sync.registerPlayer, canFollow, stream, itemId]);

  // Closing the player is not leaving the group, but the others stop waiting for it.
  const closedByGroupRef = useRef(false);
  const closeForGroup = () => {
    closedByGroupRef.current = true;
    // The small window would stay, black: React takes no view away while it is up.
    void videoRef.current?.stopPictureInPicture().catch(() => {});
    closeRef.current();
  };
  useEffect(() => {
    if (!followsGroupsInJsPlayer) return;
    const closed = groupPlayerOpened();
    return () => {
      closed();
      if (closedByGroupRef.current) return;
      // A new screen in this one's place (another quality) mounts only after this ran. No
      // timer: Android stops those in picture in picture.
      queueMicrotask(() => {
        const { enabled, watching, stopWatching } = syncRef.current;
        if (isGroupPlayerOpen() || !enabled || !watching) return;
        void stopWatching().catch(() => {});
      });
    };
  }, []);

  useEffect(() => {
    if (inGroup) return retainInBackground();
  }, [inGroup, retainInBackground]);

  // Dropped from the group, the player sits paused with nothing to say why.
  const toldRef = useRef<string | null>(null);
  useEffect(() => {
    if (
      canFollow &&
      !sync.enabled &&
      sync.error &&
      sync.error !== toldRef.current
    )
      toast.error(sync.error);
    toldRef.current = sync.error;
  }, [canFollow, sync.enabled, sync.error]);

  const ask = useCallback((request: () => Promise<void>) => {
    void request().catch(() => {
      if (syncRef.current.error) toast.error(syncRef.current.error);
    });
  }, []);

  /** Buttons outside the app's own controls, and what only the view can tell. */
  const onSyncPlayAction = useCallback(
    ({ nativeEvent }: { nativeEvent: NativePlayerSyncPlayAction }) => {
      if (nativeEvent.action === "ended" && !engineRef.current.ready) return;
      ask(() => dispatchNativeSyncPlayAction(syncRef.current, nativeEvent));
    },
    [ask],
  );

  const onEngineState = useCallback(
    ({
      isReadyToSeek,
      isLoading,
      isPlaying,
      isPaused,
    }: MpvOnPlaybackStateChangePayload) => {
      const engine = engineRef.current;
      if (isReadyToSeek !== undefined) engine.ready = isReadyToSeek;
      if (isPlaying !== undefined) engine.playing = isPlaying;
      else if (isPaused !== undefined) engine.playing = !isPaused;
      if (isLoading !== undefined) {
        engine.buffering = isLoading;
        if (syncRef.current.enabled) reporter.update(isLoading, engine.ready);
      }
      if (isReadyToSeek && syncRef.current.enabled)
        syncRef.current.notifyReady();
    },
    [reporter],
  );

  const onEnginePosition = useCallback((seconds: number) => {
    // Before it is ready mpv says 0:00, wherever it starts.
    if (!engineRef.current.ready) return;
    engineRef.current.positionTicks = seconds * 10_000_000;
    if (syncRef.current.enabled) syncRef.current.notifyProgress();
  }, []);

  const { group, connected, currentPlaylistItemId, hasNext, hasPrevious } =
    sync;
  const groupId = group?.GroupId;
  const syncPlay = useMemo(
    () =>
      inGroup && groupId
        ? {
            groupId,
            connected,
            currentPlaylistItemId: currentPlaylistItemId ?? undefined,
            hasNext,
            hasPrevious,
          }
        : null,
    [inGroup, groupId, connected, currentPlaylistItemId, hasNext, hasPrevious],
  );

  const togglePlay = useCallback(() => {
    lightHapticFeedback();
    const { requestPause, requestUnpause } = syncRef.current;
    ask(isPlayingRef.current ? requestPause : requestUnpause);
  }, [ask]);
  const seek = useCallback(
    (positionMs: number) =>
      ask(() => syncRef.current.requestSeek(Math.round(msToTicks(positionMs)))),
    [ask],
  );

  // Not while it plays: which episode this is stands there. The name last: a long one is cut off
  // at its end.
  const status =
    connected && sync.groupState === "Playing"
      ? undefined
      : [
          connected
            ? t(`syncplay.states.${sync.groupState || "Idle"}`)
            : t("syncplay.reconnecting"),
          group?.GroupName,
        ]
          .filter(Boolean)
          .join(" · ");
  const playerGroup = useMemo<PlayerGroup | null>(
    () =>
      inGroup
        ? {
            status,
            hasNext,
            next: () => ask(syncRef.current.requestNext),
            previous: () => ask(syncRef.current.requestPrevious),
            playItem: (target) => {
              if (target.Id)
                void playMedia(
                  { itemId: target.Id, offline: false },
                  { item: target },
                );
            },
            openHere: (req) => {
              if (req.offline || req.itemId === routeItemId) return false;
              // A new screen would close picture in picture and undo the lock.
              void videoRef.current?.pause();
              // No tracks named: the viewer's usual ones. The quality stays.
              router.setParams({
                itemId: req.itemId,
                audioIndex: "",
                subtitleIndex: "",
                mediaSourceId: "",
                playbackPosition: req.playbackPositionTicks?.toString() ?? "",
              });
              return true;
            },
          }
        : null,
    [inGroup, status, hasNext, ask, playMedia, router, routeItemId],
  );

  return {
    group: playerGroup,
    togglePlay,
    seek,
    /** For the view. */
    syncPlay,
    onSyncPlayAction,
    onEngineState,
    onEnginePosition,
  };
};
