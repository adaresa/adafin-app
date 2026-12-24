import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useLocalSearchParams } from "expo-router";
import { useAtomValue } from "jotai";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSharedValue } from "react-native-reanimated";
import "@/web/theme";
import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import useRouter from "@/hooks/useAppRouter";
import { useMediaSegments } from "@/hooks/useMediaSegments";
import { usePlaybackManager } from "@/hooks/usePlaybackManager";
import usePlaybackSpeed from "@/hooks/usePlaybackSpeed";
import { useInvalidatePlaybackProgressCache } from "@/hooks/useRevalidatePlaybackProgressCache";
import { useServerVersion } from "@/hooks/useServerVersion";
import type { TechnicalInfo } from "@/modules/mpv-player";
import { checkApiReachable } from "@/providers/NetworkStatusProvider";
import { apiAtom } from "@/utils/atoms/api";
import { useSettings } from "@/utils/atoms/settings";
import { playerQualityOptions } from "@/utils/bitrate";
import { isLiveTvItem } from "@/utils/jellyfin/media/isLiveTvItem";
import { getPlayingRunTimeTicks } from "@/utils/jellyfin/mediaSourceVersion";
import {
  getPlayMethod,
  parseTranscodeReasons,
} from "@/utils/jellyfin/playMethod";
import { forgetRefusedFile, refusePlayback } from "@/utils/profiles/native.web";
import {
  SEGMENT_SKIP_KEY,
  SEGMENT_SKIPPED_KEY,
  useSegments,
} from "@/utils/segments";
import { rememberSeriesTrackFromRow } from "@/utils/seriesTrackMemory";
import {
  markStillWatchingInput,
  recordStillWatchingAutoplay,
  resetStillWatchingSession,
} from "@/utils/stillWatching";
import { msToTicks, ticksToSeconds } from "@/utils/time";
import { adjacentItemRoute } from "../adjacentItemRoute";
import { useNextEpisodeOffer } from "../controls/hooks/useNextEpisodeOffer";
import { TechnicalInfoOverlay } from "../controls/TechnicalInfoOverlay";
import {
  PlaybackSpeedScope,
  updatePlaybackSpeedSettings,
} from "../controls/utils/playback-speed-settings";
import {
  type DirectPlayerRoute,
  type DirectStream,
  type StreamWishes,
  useDirectPlayerMedia,
} from "../direct/useDirectPlayerMedia";
import { useDirectPlayerRemote } from "../direct/useDirectPlayerRemote";
import { useDirectPlayerReports } from "../direct/useDirectPlayerReports";
import { isPlaceholderTick } from "../sessionPosition";
import { SUBTITLES_OFF } from "../subtitleIndex";
import { Flash, type FlashOf } from "./Flash";
import { MoreMenu } from "./MoreMenu";
import { ChapterChoices, EpisodeChoices, PlayerMenu } from "./PlayerMenu";
import {
  Backdrop,
  PlayerNotice,
  PlayerTrouble,
  Spinner,
} from "./PlayerScreens";
import type { PlayerCommand } from "./playerKeys";
import { NextCard, SkipButton } from "./SkipAndNext";
import { Subtitles } from "./Subtitles";
import { needsNewStream } from "./subtitleKind";
import { TracksMenu } from "./TracksMenu";
import { useAwake } from "./useAwake";
import { type StreamTrouble, useBrowserStream } from "./useBrowserStream";
import { useFinalReport } from "./useFinalReport";
import { useFullScreen } from "./useFullScreen";
import { useMediaSession } from "./useMediaSession";
import { usePlayerKeys } from "./usePlayerKeys";
import { useVideoState } from "./useVideoState";
import { type Menu, WebControls } from "./WebControls";
import css from "./WebPlayer.module.css";

const REPORT_EVERY_S = 10;
const LOST_RETRY_MS = 5000;
/** Stands in until the title is known, so the hooks below need no other shape. */
const NO_ITEM: BaseItemDto = {};

/**
 * The player in a browser. The negotiation, the reports, the segments and the
 * choice of tracks are the app's own; the video element, the subtitles over it
 * and the controls are the browser's.
 */
export function WebPlayer() {
  const { t } = useTranslation();
  const router = useRouter();
  const api = useAtomValue(apiAtom);
  const { settings, updateSettings } = useSettings();
  const route = useLocalSearchParams<
    DirectPlayerRoute & Record<string, string>
  >();
  const video = useRef<HTMLVideoElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const stopped = useRef(false);
  const playingRef = useRef(false);
  const livePosition = useRef<DirectStream | null>(null);
  const lastReport = useRef(0);
  /** Where the viewer is in the item that is on, for the stream that takes over from this one. */
  const place = useRef<number | null>(null);
  const position = useSharedValue(0);
  const [started, setStarted] = useState(false);
  const [trouble, setTrouble] = useState<StreamTrouble | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [duration, setDuration] = useState(0);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [held, setHeld] = useState(false);
  const [info, setInfo] = useState(false);
  const [flash, setFlash] = useState<FlashOf | null>(null);
  const [stillWatching, setStillWatching] = useState(false);

  const state = useVideoState(video);
  const { playing, time, setTime } = state;
  const { seek: moveTo } = state;
  const seek = useCallback(
    (to: number) => {
      moveTo(to);
      // Now: a change of track right after it must start from there.
      place.current = video.current?.currentTime ?? place.current;
    },
    [moveTo],
  );

  const media = useDirectPlayerMedia({
    route,
    isPlaybackStoppedRef: stopped,
    setTracksReady: () => {},
    onNewItem: () => {
      forgetRefusedFile();
      setStarted(false);
      setTrouble(null);
      setDuration(0);
      setTime(0);
      setMenu(null);
      state.setWaiting(true);
      position.set(0);
      place.current = null;
      livePosition.current = null;
    },
  });
  const { stream, startTicks, audioIndex, subtitleIndex } = media;
  const item = media.item?.Id === route.itemId ? media.item : null;
  const source = stream?.mediaSource;
  const streams = source?.MediaStreams ?? [];
  const live = isLiveTvItem(item);
  // A playlist is as long as the server says; a file knows better itself.
  const length =
    source && !source.TranscodingUrl && duration > 0
      ? duration
      : item
        ? ticksToSeconds(getPlayingRunTimeTicks(item, source))
        : 0;

  const playbackManager = usePlaybackManager({ item, isOffline: false });
  const { nextItem, previousItem } = playbackManager;
  const reports = useDirectPlayerReports({
    item,
    itemId: route.itemId,
    stream,
    mediaSourceId: source?.Id ?? route.mediaSourceId,
    offline: false,
    startTicks,
    progress: position,
    livePositionStreamRef: livePosition,
    playbackManager,
    isPlaying: playing,
    isPlayingRef: playingRef,
    isPlaybackStoppedRef: stopped,
    hasPlaybackStarted: started,
    currentAudioIndex: audioIndex,
    currentSubtitleIndex: subtitleIndex,
    isMuted: state.muted,
  });
  useFinalReport(api, reports.currentPlayStateInfo);
  const refreshProgress = useInvalidatePlaybackProgressCache();
  useEffect(
    () => () => {
      void refreshProgress();
    },
    [],
  );

  // --- The stream, and what to do when it will not play ---

  const hereTicks = () =>
    place.current === null ? startTicks : msToTicks(place.current * 1000);
  const hereParam = () => ({ playbackPosition: String(hereTicks()) });
  const reload = (wishes: StreamWishes = {}) => {
    setTrouble(null);
    state.setWaiting(true);
    void media.refetchStreamRef.current?.({
      audioIndex,
      subtitleIndex,
      startTicks: hereTicks(),
      ...wishes,
    });
  };
  const reloadRef = useRef(reload);
  useEffect(() => {
    reloadRef.current = reload;
  });
  useBrowserStream({
    video,
    stream,
    startAt: () => ticksToSeconds(hereTicks()),
    startPaused: () => started && !playingRef.current,
    onRefusedPlay: () => {
      state.setWaiting(false);
      setBlocked(true);
    },
    isServerThere: () => checkApiReachable(api?.basePath),
    onTrouble: (what, carried) => {
      if (
        what === "unplayable" &&
        refusePlayback({
          asFile: !source?.TranscodingUrl,
          videoCodec: carried ?? streams.find((s) => s.Type === "Video")?.Codec,
        })
      ) {
        return reload();
      }
      setTrouble(what);
    },
  });
  const failed =
    trouble === "failed" ||
    trouble === "unplayable" ||
    media.streamStatus.isError ||
    media.itemStatus.isError;
  const lost = trouble === "offline";
  useEffect(() => {
    if (!lost) return;
    const retry = setInterval(async () => {
      if (await checkApiReachable(api?.basePath)) reloadRef.current();
    }, LOST_RETRY_MS);
    return () => clearInterval(retry);
  }, [lost, api?.basePath]);
  const retry = () => {
    // Without the title itself there is nothing to ask a stream for.
    if (!item) window.location.reload();
    else reload();
  };

  const { playbackSpeed } = usePlaybackSpeed(item, settings);
  const speed = live ? 1 : playbackSpeed;
  useEffect(() => {
    if (!video.current) return;
    // The default too: a new source starts at it.
    video.current.defaultPlaybackRate = speed;
    video.current.playbackRate = speed;
  }, [speed, stream]);

  const onTime = () => {
    const element = video.current;
    // Taken apart for the next stream it reads 0, which is no position.
    if (!element || !stream || element.readyState < 1) return;
    const { currentTime } = element;
    if (
      isPlaceholderTick(
        currentTime,
        hereTicks(),
        livePosition.current === stream,
      )
    ) {
      return;
    }
    livePosition.current = stream;
    place.current = currentTime;
    position.set(currentTime * 1000);
    setTime(currentTime);
    state.readBuffered();
    if (Math.abs(currentTime - lastReport.current) < REPORT_EVERY_S) return;
    lastReport.current = currentTime;
    const report = reports.currentPlayStateInfo();
    if (report) reports.reportProgress(stream, report);
    // So that a reload of the page goes on from here.
    if (!live) router.setParams(hereParam());
  };

  // --- Leaving, and going on to another item ---

  const close = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/(auth)/(tabs)/(home)");
  }, [router]);
  const serverVersion = useServerVersion({
    staleTime: Number.POSITIVE_INFINITY,
  });

  const segments = useSegments(route.itemId, false, undefined, api);
  const seekMs = useCallback((ms: number) => seek(ms / 1000), [seek]);
  const {
    activeSegment,
    skipActiveSegment,
    showSkipButton,
    isOutroActive,
    skipOutro,
    hasContentAfterCredits,
    skippedNotice,
  } = useMediaSegments({
    segments: segments.data,
    currentTime: time * 1000,
    maxMs: length * 1000,
    seek: seekMs,
    play: state.play,
    isPlaying: playing,
    isBuffering: state.waiting,
  });
  const remainingMs = Math.max(0, length - time) * 1000;
  const offer = useNextEpisodeOffer({
    item: item ?? NO_ITEM,
    nextItem,
    currentTime: time * 1000,
    remainingTime: remainingMs,
    maxMs: length * 1000,
    playbackSpeed: speed,
    isOutroActive,
    hasContentAfterCredits,
    pause: state.pause,
    stillWatchingVisible: stillWatching,
    setStillWatchingVisible: setStillWatching,
  });
  const declinedFor = useRef<string | null>(null);

  const goTo = (target: BaseItemDto, byHand: boolean) => {
    if (byHand) resetStillWatchingSession();
    else recordStillWatchingAutoplay();
    offer.disarmStillWatching();
    setStillWatching(false);
    router.setParams(
      adjacentItemRoute({
        item: target,
        settings,
        route,
        offline: false,
        playing: { mediaSource: source, downloaded: undefined },
        nextDownload: undefined,
        serverVersion,
      }),
    );
  };
  const goToByHand = (target: BaseItemDto) => goTo(target, true);
  const next = nextItem ? () => goToByHand(nextItem) : undefined;
  const previous = previousItem ? () => goToByHand(previousItem) : undefined;
  const onEnded = () => {
    if (stillWatching) return;
    if (offer.stillWatchingRequired) return setStillWatching(true);
    if (
      nextItem &&
      offer.willShowNextEpisode &&
      declinedFor.current !== item?.Id
    ) {
      goTo(nextItem, false);
    } else {
      close();
    }
  };

  // --- Tracks, quality and speed ---

  const chosenAudio = audioIndex ?? source?.DefaultAudioStreamIndex ?? -1;
  const track = (index: number) =>
    streams.find((s) => s.Index === index && s.Type === "Subtitle");
  // Another sound track is another stream, from where this one is.
  const takeAudio = (index: number) => reload({ audioIndex: index });
  const takeSubtitle = (index: number) => {
    if (needsNewStream(track(subtitleIndex), track(index))) {
      reload({ subtitleIndex: index });
    }
  };
  const remember = (kind: "audio" | "subtitle", index: number) => {
    const stream = streams.find((s) => s.Index === index);
    rememberSeriesTrackFromRow({
      item,
      kind,
      row: {
        kind: index === SUBTITLES_OFF ? "off" : "server",
        language: stream?.Language ?? undefined,
        forced: stream?.IsForced === true,
      },
      settings,
    });
  };
  const chooseAudio = (index: number) => {
    remember("audio", index);
    router.setParams({ audioIndex: String(index), ...hereParam() });
    takeAudio(index);
  };
  const chooseSubtitle = (index: number) => {
    remember("subtitle", index);
    router.setParams({ subtitleIndex: String(index), ...hereParam() });
    takeSubtitle(index);
  };
  const lastSubtitle = useRef(SUBTITLES_OFF);
  useEffect(() => {
    if (subtitleIndex !== SUBTITLES_OFF) lastSubtitle.current = subtitleIndex;
  }, [subtitleIndex]);
  /** Off, and back to the ones that were on. */
  const switchSubtitles = () => {
    if (subtitleIndex !== SUBTITLES_OFF) return chooseSubtitle(SUBTITLES_OFF);
    if (track(lastSubtitle.current)) chooseSubtitle(lastSubtitle.current);
    else openMenu("tracks");
  };
  const quality = playerQualityOptions(
    t,
    route.bitrateValue,
    settings.defaultBitrate,
    item,
  ).map((option) => ({
    key: option.value,
    label: option.label,
    selected: option.selected,
    choose: () => {
      if (option.selected) return;
      setTrouble(null);
      state.setWaiting(true);
      router.setParams({ bitrateValue: option.value, ...hereParam() });
    },
  }));

  // --- The hands on it ---

  const covered = failed || lost || stillWatching;
  const { shown, awake, wake, sleep } = useAwake(
    !playing || menu !== null || held || !started,
  );
  const stir = () => {
    markStillWatchingInput();
    wake();
  };
  const show = (icon: FlashOf["icon"], text?: string) =>
    setFlash((before) => ({ id: (before?.id ?? 0) + 1, icon, text }));
  const fullScreen = useFullScreen(frame);
  const toggle = () => {
    show(playing ? "pause" : "play");
    state.toggle();
  };
  const skip = (by: number) => {
    if (live) return;
    show(by < 0 ? "backward" : "forward", `${Math.abs(by)}`);
    seek((video.current?.currentTime ?? 0) + by);
  };
  const opener = useRef<Element | null>(null);
  const openMenu = (wanted: Menu) => {
    opener.current = document.activeElement;
    setMenu((open) => (open === wanted ? null : wanted));
  };
  const closeMenu = () => {
    setMenu(null);
    if (opener.current instanceof HTMLElement) opener.current.focus();
  };

  const showCredits =
    isOutroActive && (hasContentAfterCredits || !offer.willShowNextEpisode);
  const segmentSkip =
    showSkipButton && activeSegment
      ? {
          label: t(SEGMENT_SKIP_KEY[activeSegment.type]),
          run: () => skipActiveSegment(),
        }
      : showCredits
        ? { label: t(SEGMENT_SKIP_KEY.Outro), run: () => skipOutro() }
        : null;

  const runCommand = (command: PlayerCommand) => {
    if (typeof command === "object") {
      if (!live && length > 0) seek((length * command.tenth) / 10);
      return;
    }
    const commands: Record<typeof command, () => void> = {
      togglePlay: toggle,
      back: () => skip(-settings.rewindSkipTime),
      forward: () => skip(settings.forwardSkipTime),
      louder: () => {
        state.changeVolume((video.current?.volume ?? 1) + 0.05);
        show("volume");
      },
      quieter: () => {
        state.changeVolume((video.current?.volume ?? 1) - 0.05);
        show("volumeDown");
      },
      mute: () => {
        state.toggleMute();
        show(state.muted ? "volume" : "muted");
      },
      fullScreen: () => fullScreen.toggle?.(),
      skip: () => segmentSkip?.run(),
      next: () => next?.(),
      subtitles: switchSubtitles,
      // In full screen the browser takes Escape for itself.
      escape: () => (menu ? closeMenu() : close()),
    };
    commands[command]();
  };
  usePlayerKeys(runCommand, stir, !covered);

  useMediaSession(item, playing, {
    play: state.play,
    pause: state.pause,
    seek,
    skip,
    back: settings.rewindSkipTime,
    forward: settings.forwardSkipTime,
    next,
    previous,
  });
  useDirectPlayerRemote({
    item,
    stream,
    offline: false,
    settings,
    isPlayingRef: playingRef,
    isPlaybackStoppedRef: stopped,
    progress: position,
    seek: seekMs,
    togglePlay: state.toggle,
    toggleMute: state.toggleMute,
    stop: () => {
      void reports.reportPlaybackStopped();
      stopped.current = true;
      state.pause();
    },
    showControls: wake,
    nextItem,
    previousItem,
    goToItem: goToByHand,
    handleAudioIndexChange: takeAudio,
    handleSubtitleIndexChange: takeSubtitle,
    currentPlayStateInfo: reports.currentPlayStateInfo,
    reportProgress: reports.reportProgress,
  });

  const getTechnicalInfo = useCallback(async (): Promise<TechnicalInfo> => {
    const picture = streams.find((s) => s.Type === "Video");
    const sound = streams.find((s) => s.Index === chosenAudio);
    return {
      videoWidth: video.current?.videoWidth,
      videoHeight: video.current?.videoHeight,
      videoCodec: picture?.Codec ?? undefined,
      audioCodec: sound?.Codec ?? undefined,
      droppedFrames:
        video.current?.getVideoPlaybackQuality?.().droppedVideoFrames,
    };
  }, [streams, chosenAudio]);

  const controlsShown = shown && !covered;
  const raised = controlsShown ? css.raised : "";
  return (
    <section
      ref={frame}
      aria-label={item?.Name ?? undefined}
      className={`${css.player} ${shown || covered ? "" : css.asleep} ${raised}`}
      onPointerMove={(event) => {
        if (event.pointerType === "mouse") stir();
      }}
      onMouseLeave={sleep}
    >
      <div className={css.picture}>
        <video
          ref={video}
          className={css.video}
          crossOrigin='anonymous'
          playsInline
          {...state.events}
          onPlay={() => {
            playingRef.current = true;
            setBlocked(false);
            state.events.onPlay();
          }}
          onPlaying={() => {
            setStarted(true);
            state.events.onPlaying();
          }}
          onPause={() => {
            playingRef.current = false;
            state.events.onPause();
          }}
          onDurationChange={(event) => {
            const { duration: full } = event.currentTarget;
            setDuration(Number.isFinite(full) ? full : 0);
          }}
          onTimeUpdate={onTime}
          onEnded={onEnded}
        />
      </div>
      <div className={css.shade} />
      {!started ? (
        <Backdrop item={item} />
      ) : covered ? null : (
        <div className={css.words}>
          <Subtitles
            video={video}
            api={api}
            itemId={route.itemId}
            stream={stream}
            track={track(subtitleIndex)}
            atTop={menu === "tracks"}
          />
        </div>
      )}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the space bar does the same */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the space bar does the same */}
      <div
        className={css.hit}
        onClick={(event) => {
          const { pointerType } = event.nativeEvent as unknown as PointerEvent;
          if (menu) return setMenu(null);
          if (pointerType !== "touch") return toggle();
          if (awake && playing) sleep();
          else stir();
        }}
        onDoubleClick={fullScreen.toggle}
      />
      {item ? (
        <div className={css.info}>
          <TechnicalInfoOverlay
            showControls={controlsShown}
            topOffset={72}
            visible={info}
            getTechnicalInfo={getTechnicalInfo}
            playMethod={stream ? getPlayMethod(stream, false) : undefined}
            transcodeReasons={parseTranscodeReasons(source?.TranscodingUrl)}
            mediaSource={source}
            item={item}
            currentAudioIndex={chosenAudio}
            currentSubtitleIndex={subtitleIndex}
          />
        </div>
      ) : null}
      {state.waiting && !covered && !blocked ? <Spinner /> : null}
      <Flash flash={flash} />
      {skippedNotice ? (
        <p className={css.skipped} role='status'>
          {t(SEGMENT_SKIPPED_KEY[skippedNotice])}
        </p>
      ) : null}
      {blocked && !covered ? (
        <button
          type='button'
          className={css.start}
          aria-label={t("player.play")}
          onClick={state.play}
        >
          <TideIcon name='play' size={56} color={tide.onAccent} />
        </button>
      ) : null}
      {item ? (
        <WebControls
          item={item}
          sourceId={source?.Id}
          shown={controlsShown}
          live={live}
          playing={playing}
          time={time}
          length={length}
          buffered={state.buffered}
          volume={state.volume}
          fullScreen={fullScreen.active}
          back={settings.rewindSkipTime}
          forward={settings.forwardSkipTime}
          menu={menu}
          onMenu={openMenu}
          onToggle={state.toggle}
          onSeek={seek}
          onHold={setHeld}
          onSkip={(by) => seek(time + by)}
          onVolume={state.changeVolume}
          onMute={state.toggleMute}
          onFullScreen={fullScreen.toggle}
          onClose={close}
          onNext={next}
        >
          {menu === "tracks" ? (
            <TracksMenu
              streams={streams}
              audioIndex={chosenAudio}
              subtitleIndex={subtitleIndex}
              onAudio={chooseAudio}
              onSubtitle={chooseSubtitle}
            />
          ) : null}
          {menu === "chapters" ? (
            <PlayerMenu label={t("chapters.title")} shape='start'>
              <ChapterChoices item={item} time={time} onSeek={seek} />
            </PlayerMenu>
          ) : null}
          {menu === "episodes" ? (
            <PlayerMenu label={t("player.episodes")} shape='wide'>
              <EpisodeChoices
                item={item}
                place={length > 0 ? time / length : 0}
                onPlay={goToByHand}
              />
            </PlayerMenu>
          ) : null}
          {menu === "more" ? (
            <MoreMenu
              speed={speed}
              onSpeed={
                live
                  ? undefined
                  : (value) =>
                      updatePlaybackSpeedSettings(
                        value,
                        PlaybackSpeedScope.All,
                        item,
                        settings,
                        updateSettings,
                      )
              }
              quality={quality}
              onPrevious={previous}
              info={info}
              onInfo={
                settings.showTechnicalDetails
                  ? () => setInfo((on) => !on)
                  : undefined
              }
            />
          ) : null}
        </WebControls>
      ) : null}
      {covered || menu ? null : (
        <div className={css.corner}>
          {segmentSkip ? (
            <SkipButton label={segmentSkip.label} onSkip={segmentSkip.run} />
          ) : null}
          {offer.showNextEpisode && nextItem && next ? (
            <NextCard
              item={nextItem}
              counting={offer.autoAdvanceNextEpisode}
              remainingMs={remainingMs}
              onPlay={next}
              onDecline={() => {
                declinedFor.current = item?.Id ?? null;
                offer.declineNextEpisode();
              }}
            />
          ) : null}
        </div>
      )}
      {stillWatching && next ? (
        <PlayerNotice
          title={t("player.still_watching")}
          main={{ label: t("player.continue_watching"), onPress: next }}
          other={{ label: t("player.go_back"), onPress: close }}
        />
      ) : null}
      {failed || lost ? (
        <PlayerTrouble
          offline={lost}
          message={media.failure}
          onRetry={retry}
          onClose={close}
        />
      ) : null}
    </section>
  );
}
