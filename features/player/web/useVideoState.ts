import {
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { storage } from "@/utils/mmkv";

const VOLUME_KEY = "webPlayer.volume";

/** What the `<video>` is doing, and the hands on it. */
export const useVideoState = (video: RefObject<HTMLVideoElement | null>) => {
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(true);
  /** In seconds. */
  const [time, setTime] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);

  // The next film is as loud as the last.
  useEffect(() => {
    const kept = storage.getNumber(VOLUME_KEY);
    if (video.current && kept !== undefined) video.current.volume = kept;
  }, [video]);

  const readBuffered = useCallback(() => {
    const element = video.current;
    if (!element) return;
    // What is loaded from here on, not a piece left over from before a jump.
    for (let i = 0; i < element.buffered.length; i++) {
      if (
        element.buffered.start(i) <= element.currentTime + 0.5 &&
        element.buffered.end(i) >= element.currentTime
      ) {
        setBuffered(element.buffered.end(i));
        return;
      }
    }
  }, [video]);

  const play = useCallback(
    () => void video.current?.play().catch(() => {}),
    [video],
  );
  const pause = useCallback(() => video.current?.pause(), [video]);
  const toggle = useCallback(
    () => (video.current?.paused ? play() : pause()),
    [video, play, pause],
  );
  const seek = useCallback(
    (to: number) => {
      const element = video.current;
      if (!element) return;
      const end = Number.isFinite(element.duration)
        ? element.duration
        : Number.POSITIVE_INFINITY;
      element.currentTime = Math.min(Math.max(0, to), end);
      setTime(element.currentTime);
    },
    [video],
  );
  const changeVolume = useCallback(
    (to: number) => {
      const element = video.current;
      if (!element) return;
      // In twentieths, so ten steps down from full end at silence and not beside it.
      element.volume = Math.min(1, Math.max(0, Math.round(to * 20) / 20));
      element.muted = false;
      storage.set(VOLUME_KEY, element.volume);
    },
    [video],
  );
  const toggleMute = useCallback(() => {
    const element = video.current;
    if (!element) return;
    // Sound that was slid down to nothing comes back too.
    if (!element.muted && element.volume === 0) changeVolume(0.5);
    else element.muted = !element.muted;
  }, [video, changeVolume]);

  const events = useMemo(
    () => ({
      onPlay: () => setPlaying(true),
      onPause: () => setPlaying(false),
      onWaiting: () => setWaiting(true),
      onSeeking: () => setWaiting(true),
      onPlaying: () => setWaiting(false),
      onCanPlay: () => setWaiting(false),
      onProgress: readBuffered,
      onVolumeChange: () => {
        setVolume(video.current?.volume ?? 1);
        setMuted(video.current?.muted ?? false);
      },
    }),
    [video, readBuffered],
  );

  return {
    playing,
    waiting,
    setWaiting,
    time,
    setTime,
    buffered,
    volume: muted ? 0 : volume,
    muted: muted || volume === 0,
    events,
    readBuffered,
    play,
    pause,
    toggle,
    seek,
    changeVolume,
    toggleMute,
  };
};
