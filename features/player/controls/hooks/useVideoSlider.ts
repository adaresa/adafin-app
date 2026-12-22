import { useCallback, useRef, useState } from "react";
import type { SharedValue } from "react-native-reanimated";
import { msToTicks } from "@/utils/time";

interface UseVideoSliderProps {
  progress: SharedValue<number>;
  isSeeking: SharedValue<boolean>;
  isPlaying: boolean;
  seek: (value: number) => void;
  play: () => void;
  pause: () => void;
  calculateTrickplayUrl: (progressInTicks: number) => void;
}

/** Scrubbing holds the video, and lets it go on from where it lands if it was playing. */
export function useVideoSlider(props: UseVideoSliderProps) {
  const [isSliding, setIsSliding] = useState(false);
  const [scrubMs, setScrubMs] = useState(0);
  const wasPlayingRef = useRef(false);

  // The handlers never change: a new one would rebuild the gesture under the
  // finger, and holding the video changes `isPlaying` at once.
  const latest = useRef(props);
  latest.current = props;

  const handleSliderStart = useCallback(() => {
    const { isPlaying, isSeeking, pause } = latest.current;
    setIsSliding(true);
    wasPlayingRef.current = isPlaying;
    pause();
    isSeeking.value = true;
  }, []);

  const release = useCallback(() => {
    const { isSeeking, play } = latest.current;
    setIsSliding(false);
    isSeeking.value = false;
    if (wasPlayingRef.current) play();
  }, []);

  const handleSliderComplete = useCallback(
    (value: number) => {
      const { progress, seek } = latest.current;
      const target = Math.max(0, Math.floor(value));
      progress.value = target;
      seek(target);
      release();
    },
    [release],
  );

  // Chapter list and hotkeys. `isPlaying`, not `wasPlayingRef`: that is only
  // set during a real slide.
  const seekTo = useCallback((value: number) => {
    const { isPlaying, play, progress, seek } = latest.current;
    const target = Math.max(0, Math.floor(value));
    progress.value = target;
    seek(target);
    if (isPlaying) play();
  }, []);

  const handleSliderChange = useCallback((value: number) => {
    latest.current.calculateTrickplayUrl(msToTicks(value));
    setScrubMs(value);
  }, []);

  return {
    isSliding,
    scrubMs,
    handleSliderStart,
    handleSliderComplete,
    handleSliderCancel: release,
    handleSliderChange,
    seekTo,
  };
}
