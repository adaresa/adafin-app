import { useAtomValue } from "jotai";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSharedValue } from "react-native-reanimated";
import "@/web/theme";
import { useLocalSearchParams } from "expo-router";
import useRouter from "@/hooks/useAppRouter";
import { usePlaybackManager } from "@/hooks/usePlaybackManager";
import { useInvalidatePlaybackProgressCache } from "@/hooks/useRevalidatePlaybackProgressCache";
import { apiAtom } from "@/utils/atoms/api";
import { msToTicks } from "@/utils/time";
import {
  type DirectPlayerRoute,
  type DirectStream,
  useDirectPlayerMedia,
} from "../direct/useDirectPlayerMedia";
import { useDirectPlayerReports } from "../direct/useDirectPlayerReports";
import { useBrowserStream } from "./useBrowserStream";
import { useSubtitles } from "./useSubtitles";
import { WebControls } from "./WebControls";
import css from "./WebPlayer.module.css";

const HIDE_AFTER_MS = 3000;
const REPORT_EVERY_S = 10;
const SKIP_S = 10;

/**
 * The player in a browser. The negotiation, the reports and the choice of
 * tracks are the app's own; the video element, the subtitles over it and the
 * controls are the browser's.
 */
export function WebPlayer() {
  const { t } = useTranslation();
  const router = useRouter();
  const api = useAtomValue(apiAtom);
  const route = useLocalSearchParams<
    DirectPlayerRoute & Record<string, string>
  >();
  const video = useRef<HTMLVideoElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const stopped = useRef(false);
  const playingRef = useRef(false);
  const livePosition = useRef<DirectStream | null>(null);
  const lastReport = useRef(0);
  const position = useSharedValue(0);
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(true);
  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState(false);
  const [time, setTime] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [awake, setAwake] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);

  const media = useDirectPlayerMedia({
    route,
    isPlaybackStoppedRef: stopped,
    setTracksReady: () => {},
    onNewItem: () => {
      setStarted(false);
      setFailed(false);
      setTime(0);
      position.set(0);
      livePosition.current = null;
    },
  });
  const { item, stream, startTicks, audioIndex, subtitleIndex } = media;
  const playbackManager = usePlaybackManager({ item, isOffline: false });
  const reports = useDirectPlayerReports({
    item,
    itemId: route.itemId,
    stream,
    mediaSourceId: stream?.mediaSource.Id ?? route.mediaSourceId,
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
    isMuted: muted,
  });
  const refreshProgress = useInvalidatePlaybackProgressCache();
  useEffect(
    () => () => {
      void refreshProgress();
    },
    [],
  );

  useBrowserStream(video, stream, startTicks, () => setFailed(true));
  const caption = useSubtitles(video, api, stream, subtitleIndex, time);

  const onTime = () => {
    const element = video.current;
    if (!element || !stream) return;
    const { currentTime } = element;
    livePosition.current = stream;
    position.set(currentTime * 1000);
    setTime(currentTime);
    if (element.buffered.length > 0) {
      setBuffered(element.buffered.end(element.buffered.length - 1));
    }
    if (Math.abs(currentTime - lastReport.current) < REPORT_EVERY_S) return;
    lastReport.current = currentTime;
    const info = reports.currentPlayStateInfo();
    if (info) reports.reportProgress(stream, info);
  };
  const onPlaying = (now: boolean) => () => {
    playingRef.current = now;
    setPlaying(now);
    if (now) setStarted(true);
  };

  const toggle = useCallback(() => {
    const element = video.current;
    if (element?.paused) void element.play();
    else element?.pause();
  }, []);
  const seek = useCallback((to: number) => {
    const element = video.current;
    if (!element) return;
    element.currentTime = Math.max(0, to);
    setTime(element.currentTime);
  }, []);
  const changeVolume = useCallback((next: number) => {
    const element = video.current;
    if (!element) return;
    element.volume = Math.min(1, Math.max(0, next));
    element.muted = element.volume === 0;
  }, []);
  const toggleMute = useCallback(() => {
    if (video.current) video.current.muted = !video.current.muted;
  }, []);
  const fullScreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void frame.current?.requestFullscreen();
  }, []);
  const close = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    if (router.canGoBack()) router.back();
    else router.replace("/(auth)/(tabs)/(home)");
  }, [router]);
  const { nextItem } = playbackManager;
  const next = nextItem?.Id
    ? () =>
        router.setParams({
          itemId: nextItem.Id,
          mediaSourceId: "",
          audioIndex: "",
          subtitleIndex: "",
          playbackPosition: "0",
        })
    : undefined;

  // Another sound track is another stream, from where this one is.
  const wantedAudio = useRef(audioIndex);
  useEffect(() => {
    const before = wantedAudio.current;
    wantedAudio.current = audioIndex;
    if (before === undefined || before === audioIndex) return;
    void media.refetchStreamRef.current?.();
  }, [audioIndex]);
  const chooseAudio = (index: number) =>
    router.setParams({
      audioIndex: String(index),
      playbackPosition: String(
        msToTicks((video.current?.currentTime ?? 0) * 1000),
      ),
    });
  const chooseSubtitle = (index: number) =>
    router.setParams({ subtitleIndex: String(index) });

  // The controls and the pointer leave while the video plays untouched.
  const wake = useCallback(() => setAwake(true), []);
  useEffect(() => {
    if (!awake || !playing || menuOpen) return;
    const timer = setTimeout(() => setAwake(false), HIDE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [awake, playing, menuOpen, time]);

  useEffect(() => {
    const skip = (by: number) => () =>
      seek((video.current?.currentTime ?? 0) + by);
    const louder = (by: number) => () =>
      changeVolume((video.current?.volume ?? 1) + by);
    const keys: Record<string, () => void> = {
      " ": toggle,
      k: toggle,
      ArrowLeft: skip(-SKIP_S),
      ArrowRight: skip(SKIP_S),
      ArrowUp: louder(0.1),
      ArrowDown: louder(-0.1),
      f: fullScreen,
      m: toggleMute,
      // In full screen the browser takes Escape for itself.
      Escape: close,
    };
    const onKey = (event: KeyboardEvent) => {
      const act = keys[event.key];
      if (!act || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      wake();
      act();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle, seek, changeVolume, fullScreen, toggleMute, close, wake]);

  const error =
    media.failure ??
    (failed || media.streamStatus.isError || media.itemStatus.isError
      ? t("player.error")
      : null);
  const shown = awake || !playing || menuOpen;

  return (
    <section
      ref={frame}
      aria-label={item?.Name ?? undefined}
      className={`${css.player} ${shown ? "" : css.asleep}`}
      onMouseMove={wake}
    >
      {/* biome-ignore lint/a11y/useMediaCaption: the subtitles are drawn over it */}
      <video
        ref={video}
        className={css.video}
        crossOrigin='anonymous'
        playsInline
        onClick={toggle}
        onDoubleClick={fullScreen}
        onTimeUpdate={onTime}
        onPlay={onPlaying(true)}
        onPause={onPlaying(false)}
        onWaiting={() => setWaiting(true)}
        onPlaying={() => setWaiting(false)}
        onSeeked={() => setWaiting(false)}
        onVolumeChange={(event) => {
          setVolume(event.currentTarget.volume);
          setMuted(event.currentTarget.muted);
        }}
        onEnded={() => (next ? next() : close())}
      />
      {caption ? (
        <p className={`${css.caption} ${shown ? css.raised : ""}`}>
          <span>{caption}</span>
        </p>
      ) : null}
      {waiting && !error ? <div className={css.spinner} /> : null}
      {error ? <p className={css.error}>{error}</p> : null}
      {item ? (
        <WebControls
          shown={shown}
          item={item}
          streams={stream?.mediaSource.MediaStreams ?? []}
          playing={playing}
          time={time}
          buffered={buffered}
          volume={muted ? 0 : volume}
          audioIndex={
            audioIndex ?? stream?.mediaSource.DefaultAudioStreamIndex ?? -1
          }
          subtitleIndex={subtitleIndex}
          onMenu={setMenuOpen}
          onToggle={toggle}
          onSeek={seek}
          onVolume={changeVolume}
          onMute={toggleMute}
          onFullScreen={fullScreen}
          onClose={close}
          onNext={next}
          onAudio={chooseAudio}
          onSubtitle={chooseSubtitle}
        />
      ) : null}
    </section>
  );
}
