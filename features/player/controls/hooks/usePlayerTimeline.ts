import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client";
import { useEffect, useRef } from "react";
import { type SharedValue, useSharedValue } from "react-native-reanimated";
import { resolveStartTicks } from "@/features/player/sessionPosition";
import { useTrickplay } from "@/hooks/useTrickplay";
import { getPlayingRunTimeTicks } from "@/utils/jellyfin/mediaSourceVersion";
import { ticksToMs } from "@/utils/time";

// The phone and TV controls' shared timeline: the playing version's runtime,
// its trickplay, and the progress it starts at.

/** The playing version's runtime (seek limit, remaining time, countdown) and trickplay. */
export function usePlayingRuntime(
  item: BaseItemDto,
  mediaSource: MediaSourceInfo | null | undefined,
) {
  const {
    trickPlayUrl,
    calculateTrickplayUrl,
    trickplayInfo,
    prefetchAllTrickplayImages,
  } = useTrickplay(item, mediaSource?.Id);

  const maxMs = ticksToMs(getPlayingRunTimeTicks(item, mediaSource));
  const max = useSharedValue(maxMs);

  useEffect(() => {
    prefetchAllTrickplayImages();
  }, [prefetchAllTrickplayImages]);

  return { trickPlayUrl, calculateTrickplayUrl, trickplayInfo, maxMs, max };
}

interface UsePlayerTimelineProps {
  item: BaseItemDto;
  progress: SharedValue<number>;
  max: SharedValue<number>;
  maxMs: number;
  /** The route's playbackPosition param. */
  playbackPosition: string | undefined;
}

/** Seeds the progress with where the player starts, and keeps max current. */
export function usePlayerTimeline({
  item,
  progress,
  max,
  maxMs,
  playbackPosition,
}: UsePlayerTimelineProps) {
  // Read when the item changes only: the player rewrites the param as it goes.
  const playbackPositionRef = useRef(playbackPosition);
  playbackPositionRef.current = playbackPosition;

  useEffect(() => {
    if (item) {
      // Where the player starts, not the item's resume point: that is the
      // primary version's, and can lie past the end of a shorter cut.
      progress.value = ticksToMs(
        resolveStartTicks(
          playbackPositionRef.current,
          item.UserData?.PlaybackPositionTicks,
        ),
      );
    }
  }, [item, progress]);

  useEffect(() => {
    max.value = maxMs;
  }, [maxMs, max]);
}
