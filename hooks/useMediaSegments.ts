import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MediaTimeSegment } from "@/providers/Downloads/types";
import type { SegmentSkipMode } from "@/utils/atoms/settings";
import type { SegmentBuckets } from "@/utils/segments";
import { type SegmentType, useSegmentSkipper } from "./useSegmentSkipper";

const noop = () => {};

// Delays the first auto-skip: seeking a transcode at its first frame asks for
// a segment it has not produced yet and stalls at 0:00.
const AUTO_SKIP_ARM_DELAY_MS = 1500;

// Credits ending this close to the end count as running to it, so the
// next-episode countdown takes over: segment ends and durations often disagree.
const CONTENT_AFTER_CREDITS_BUFFER_SECONDS = 5;

const SKIPPED_NOTICE_MS = 3000;

export interface ActiveSegment {
  type: SegmentType;
  currentSegment: MediaTimeSegment;
  skipSegment: (useHaptics?: boolean) => void;
  skipMode: SegmentSkipMode;
}

interface UseMediaSegmentsProps {
  segments: SegmentBuckets | undefined;
  /** In ms. */
  currentTime: number;
  /** In ms. */
  maxMs?: number;
  /** Expects ms. */
  seek: (ms: number) => void;
  play: () => void;
  isPlaying: boolean;
  /** Auto-skip waits for this to clear. */
  isBuffering?: boolean;
}

export interface UseMediaSegmentsReturn {
  /** Highest-priority segment under the playhead, excluding 'none' types. */
  activeSegment: ActiveSegment | null;
  skipActiveSegment: (useHaptics?: boolean) => void;
  /** An active segment that is not the outro. */
  showSkipButton: boolean;
  /** The outro is under the playhead and its mode is "ask". */
  isOutroActive: boolean;
  skipOutro: (useHaptics?: boolean) => void;
  hasContentAfterCredits: boolean;
  /** The type an automatic skip just jumped over, for a few seconds. */
  skippedNotice: SegmentType | null;
}

/**
 * Media-segment handling shared by the phone and TV controls. One auto-skip
 * driver, so overlapping auto segments can't fire competing seeks.
 */
export const useMediaSegments = ({
  segments,
  currentTime,
  maxMs,
  seek,
  play,
  isPlaying,
  isBuffering = false,
}: UseMediaSegmentsProps): UseMediaSegmentsReturn => {
  // Segment boundaries are fractional seconds: no flooring.
  const currentTimeSeconds = currentTime / 1000;
  const maxSeconds = maxMs ? maxMs / 1000 : undefined;

  // Some seeks resume from the pre-seek position without a delayed play.
  const playTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playingRef = useRef(isPlaying);
  useEffect(() => {
    playingRef.current = isPlaying;
  }, [isPlaying]);
  useEffect(() => {
    return () => {
      if (playTimeoutRef.current) clearTimeout(playTimeoutRef.current);
    };
  }, []);

  const seekSeconds = useCallback(
    (timeInSeconds: number) => {
      if (playTimeoutRef.current) clearTimeout(playTimeoutRef.current);
      seek(timeInSeconds * 1000);
      playTimeoutRef.current = setTimeout(() => {
        if (playingRef.current) play();
        playTimeoutRef.current = null;
      }, 200);
    },
    [seek, play],
  );

  const introSkipper = useSegmentSkipper({
    segments: segments?.introSegments ?? [],
    segmentType: "Intro",
    currentTime: currentTimeSeconds,
    seek: seekSeconds,
  });
  const outroSkipper = useSegmentSkipper({
    segments: segments?.creditSegments ?? [],
    segmentType: "Outro",
    currentTime: currentTimeSeconds,
    totalDuration: maxSeconds,
    seek: seekSeconds,
  });
  const recapSkipper = useSegmentSkipper({
    segments: segments?.recapSegments ?? [],
    segmentType: "Recap",
    currentTime: currentTimeSeconds,
    seek: seekSeconds,
  });
  const commercialSkipper = useSegmentSkipper({
    segments: segments?.commercialSegments ?? [],
    segmentType: "Commercial",
    currentTime: currentTimeSeconds,
    seek: seekSeconds,
  });
  const previewSkipper = useSegmentSkipper({
    segments: segments?.previewSegments ?? [],
    segmentType: "Preview",
    currentTime: currentTimeSeconds,
    seek: seekSeconds,
  });

  // Priority when multiple segments overlap: Commercial > Recap > Intro > Preview > Outro.
  const activeSegment = useMemo<ActiveSegment | null>(() => {
    const byPriority: Array<[SegmentType, typeof introSkipper]> = [
      ["Commercial", commercialSkipper],
      ["Recap", recapSkipper],
      ["Intro", introSkipper],
      ["Preview", previewSkipper],
      ["Outro", outroSkipper],
    ];
    for (const [type, skipper] of byPriority) {
      if (skipper.currentSegment) {
        return {
          type,
          currentSegment: skipper.currentSegment,
          skipSegment: skipper.skipSegment,
          skipMode: skipper.skipMode,
        };
      }
    }
    return null;
  }, [
    commercialSkipper.currentSegment,
    commercialSkipper.skipSegment,
    commercialSkipper.skipMode,
    recapSkipper.currentSegment,
    recapSkipper.skipSegment,
    recapSkipper.skipMode,
    introSkipper.currentSegment,
    introSkipper.skipSegment,
    introSkipper.skipMode,
    previewSkipper.currentSegment,
    previewSkipper.skipSegment,
    previewSkipper.skipMode,
    outroSkipper.currentSegment,
    outroSkipper.skipSegment,
    outroSkipper.skipMode,
  ]);

  const autoSkipTriggeredRef = useRef<string | null>(null);
  const [autoSkipArmed, setAutoSkipArmed] = useState(false);
  const [skippedNotice, setSkippedNotice] = useState<SegmentType | null>(null);

  // Reset per item only. Clearing it when the segment disappears looped: a
  // seeked transcode bounces back into a 0:00 intro, and mpv crashed.
  useEffect(() => {
    autoSkipTriggeredRef.current = null;
    setAutoSkipArmed(false);
  }, [segments]);

  useEffect(() => {
    if (autoSkipArmed || isBuffering || !isPlaying) return;
    const id = setTimeout(() => setAutoSkipArmed(true), AUTO_SKIP_ARM_DELAY_MS);
    return () => clearTimeout(id);
  }, [autoSkipArmed, isBuffering, isPlaying]);

  useEffect(() => {
    if (
      !autoSkipArmed ||
      !activeSegment ||
      !isPlaying ||
      isBuffering ||
      activeSegment.skipMode !== "auto"
    )
      return;
    const { startTime, endTime } = activeSegment.currentSegment;
    const segmentId = `${activeSegment.type}:${startTime}-${endTime}`;
    if (autoSkipTriggeredRef.current === segmentId) return;
    autoSkipTriggeredRef.current = segmentId;
    activeSegment.skipSegment(false);
    // Otherwise the jump reads as the video skipping on its own.
    setSkippedNotice(activeSegment.type);
  }, [activeSegment, isPlaying, isBuffering, autoSkipArmed]);

  useEffect(() => {
    if (!skippedNotice) return;
    const id = setTimeout(() => setSkippedNotice(null), SKIPPED_NOTICE_MS);
    return () => clearTimeout(id);
  }, [skippedNotice]);

  const isOutroActive = activeSegment?.type === "Outro";
  // "auto" gets no button, as on the native player: it would flash during the
  // arming delay.
  const wantsButton = !!activeSegment && activeSegment.skipMode === "ask";

  return {
    activeSegment,
    skipActiveSegment: activeSegment?.skipSegment ?? noop,
    showSkipButton: wantsButton && !isOutroActive,
    isOutroActive: isOutroActive && wantsButton,
    skipOutro: outroSkipper.skipSegment,
    hasContentAfterCredits:
      outroSkipper.currentSegment && maxSeconds
        ? maxSeconds - outroSkipper.currentSegment.endTime >
          CONTENT_AFTER_CREDITS_BUFFER_SECONDS
        : false,
    skippedNotice,
  };
};
