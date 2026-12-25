import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { useIsFocused } from "expo-router";
import {
  type MutableRefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { Platform } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import { registerOpenPlayer } from "@/features/player/openPlayer";
import { toDirectPlayerQuery } from "@/features/player/playRequest";
import { SUBTITLES_OFF } from "@/features/player/subtitleIndex";
import { createVolumeStepper } from "@/features/player/volumeStepper";
import useRouter from "@/hooks/useAppRouter";
import { useWebSocket } from "@/hooks/useWebsockets";
import {
  getSystemVolumeAsync,
  setSystemVolume,
  stepSystemVolume,
} from "@/modules/system-volume";
import type { Settings } from "@/utils/atoms/settings";
import { rememberSeriesTrackFromRow } from "@/utils/seriesTrackMemory";
import {
  markStillWatchingInput,
  resetStillWatchingSession,
} from "@/utils/stillWatching";
import { msToTicks, ticksToMs } from "@/utils/time";
import type { DirectStream } from "./useDirectPlayerMedia";
import type { useDirectPlayerReports } from "./useDirectPlayerReports";
import type { PlayerGroup } from "./useDirectPlayerSyncPlay";

type Reports = ReturnType<typeof useDirectPlayerReports>;

/** The phone, or any other client, as this player's remote. */
export const useDirectPlayerRemote = ({
  item,
  stream,
  offline,
  settings,
  isPlayingRef,
  isPlaybackStoppedRef,
  progress,
  seek,
  togglePlay,
  toggleMute,
  stop,
  showControls,
  nextItem,
  previousItem,
  goToItem,
  group,
  handleAudioIndexChange,
  handleSubtitleIndexChange,
  currentPlayStateInfo,
  reportProgress,
}: {
  item: BaseItemDto | null;
  stream: DirectStream | null;
  offline: boolean;
  settings: Settings;
  isPlayingRef: MutableRefObject<boolean>;
  isPlaybackStoppedRef: MutableRefObject<boolean>;
  progress: SharedValue<number>;
  /** In ms. */
  seek: (position: number) => void;
  togglePlay: () => void;
  toggleMute: () => void;
  stop: () => void;
  showControls: () => void;
  nextItem: BaseItemDto | null | undefined;
  previousItem: BaseItemDto | null | undefined;
  goToItem: (item: BaseItemDto) => void;
  /** What moves on for everybody, while the player is in a group. */
  group?: PlayerGroup | null;
  handleAudioIndexChange: (index: number) => void;
  handleSubtitleIndexChange: (index: number) => void;
  currentPlayStateInfo: Reports["currentPlayStateInfo"];
  reportProgress: Reports["reportProgress"];
}) => {
  const router = useRouter();
  const inFront = useIsFocused();

  // A panel is a screen over the player and takes its navigation: it closes
  // first. The last command to come wins, as it would without a panel.
  const waitingRef = useRef<(() => void) | null>(null);
  const inPlayer = (run: () => void) => {
    if (inFront) return run();
    const closing = waitingRef.current !== null;
    waitingRef.current = run;
    if (!closing) router.back();
  };
  useEffect(() => {
    if (!inFront) return;
    const run = waitingRef.current;
    waitingRef.current = null;
    run?.();
  }, [inFront]);

  // The viewer is there, whichever remote they hold.
  const byHand =
    <Args extends unknown[]>(run: (...args: Args) => void) =>
    (...args: Args) => {
      if (isPlaybackStoppedRef.current) return;
      markStillWatchingInput();
      run(...args);
    };

  const seekTo = (positionTicks: number) => {
    if (!item || !stream) return;
    const end = item.RunTimeTicks ?? Number.POSITIVE_INFINITY;
    const ticks = Math.min(Math.max(0, positionTicks), end);
    seek(ticksToMs(ticks));
    progress.set(ticksToMs(ticks));
    // Whoever watches the video sees where it went.
    showControls();
    // Now, and not from `progress`, which reads back late: a paused player
    // ticks no more, and the remote waits to see where it went.
    const info = currentPlayStateInfo();
    if (info) reportProgress(stream, { ...info, PositionTicks: ticks });
  };
  const seekBy = (seconds: number) =>
    seekTo(msToTicks(progress.get() + seconds * 1000));

  // Another video, from another device or the group: this screen gives way to it.
  useEffect(() =>
    registerOpenPlayer((req) => {
      if (isPlaybackStoppedRef.current) return false;
      inPlayer(() => {
        if (group?.openHere(req)) return;
        router.replace(
          `/(auth)/player/direct-player?${toDirectPlayerQuery(req)}` as any,
        );
      });
      return true;
    }),
  );

  const playItem = (target: BaseItemDto | null | undefined) => {
    if (!target) return;
    resetStillWatchingSession();
    inPlayer(() => goToItem(target));
  };

  const pickTrack = (kind: "audio" | "subtitle", index: number) => {
    const type = kind === "audio" ? "Audio" : "Subtitle";
    const off = kind === "subtitle" && index === SUBTITLES_OFF;
    const track = stream?.mediaSource?.MediaStreams?.find(
      (candidate) => candidate.Type === type && candidate.Index === index,
    );
    if (!track && !off) return;
    rememberSeriesTrackFromRow({
      item,
      kind,
      row: {
        kind: off ? "off" : "server",
        language: track?.Language ?? undefined,
        forced: track?.IsForced === true,
      },
      settings,
    });
    inPlayer(() => {
      // The player's own menus read the choice from the route.
      if (kind === "audio") {
        router.setParams({ audioIndex: String(index) });
        handleAudioIndexChange(index);
      } else {
        router.setParams({ subtitleIndex: String(index) });
        handleSubtitleIndexChange(index);
      }
    });
  };

  const volume = useMemo(
    () => createVolumeStepper(getSystemVolumeAsync, setSystemVolume),
    [],
  );
  const stepVolume = useCallback(
    async (step: number) => {
      // The TV or receiver has the volume, and says how far a step goes.
      if (Platform.isTV) return stepSystemVolume(step > 0 ? 1 : -1);
      await volume.step(step);
    },
    [volume],
  );

  useWebSocket({
    isPlayingRef,
    offline,
    togglePlay: byHand(() => {
      togglePlay();
      // Whoever watches sees that it was paused, and not stuck.
      showControls();
    }),
    stopPlayback: () => {
      // Already leaving: a second step back would leave the page under it too.
      if (isPlaybackStoppedRef.current) return;
      stop();
      inPlayer(() => {
        if (router.canGoBack()) router.back();
        // Opened by a link: nothing under it to go back to.
        else router.replace("/(auth)/(tabs)/(home)");
      });
    },
    // The player's mute, not the device's: leaving muted must not strand it at zero.
    toggleMute: byHand(toggleMute),
    seekPlayback: byHand(seekTo),
    rewindPlayback: byHand(() => seekBy(-settings.rewindSkipTime)),
    fastForwardPlayback: byHand(() => seekBy(settings.forwardSkipTime)),
    nextTrack: byHand(() => (group ? group.next() : playItem(nextItem))),
    previousTrack: byHand(() =>
      group ? group.previous() : playItem(previousItem),
    ),
    setAudioStreamIndex: byHand((index) => pickTrack("audio", index)),
    setSubtitleStreamIndex: byHand((index) => pickTrack("subtitle", index)),
    volumeUp: () => stepVolume(0.1),
    volumeDown: () => stepVolume(-0.1),
    setVolume: (percent) => {
      if (Platform.isTV) return;
      volume.set(Math.max(0, Math.min(percent, 100)) / 100);
    },
  });
};
