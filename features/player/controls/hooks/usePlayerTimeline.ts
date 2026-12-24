import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client";
import { useEffect, useRef, useState } from "react";
import { type SharedValue, useSharedValue } from "react-native-reanimated";
import { resolveStartTicks } from "@/features/player/sessionPosition";
import { useTrickplay } from "@/hooks/useTrickplay";
import { getPlayingRunTimeTicks } from "@/utils/jellyfin/mediaSourceVersion";
import { msToTicks, ticksToMs } from "@/utils/time";

/** The playing version's runtime (seek limit, remaining time, countdown) and trickplay. */
export function usePlayingRuntime(
  item: BaseItemDto,
  mediaSource: MediaSourceInfo | null | undefined,
  { progress, playing }: { progress: SharedValue<number>; playing: boolean },
) {
  const {
    trickPlayUrl,
    calculateTrickplayUrl,
    trickplayInfo,
    prefetchTrickplayAt,
  } = useTrickplay(item, mediaSource?.Id);

  const maxMs = ticksToMs(getPlayingRunTimeTicks(item, mediaSource));
  const max = useSharedValue(maxMs);

  // Once the picture runs: the first seek then finds its frames, and the start
  // of the video had the network to itself.
  const [startedId, setStartedId] = useState<string>();
  if (playing && startedId !== item.Id) setStartedId(item.Id);
  const started = startedId === item.Id;
  useEffect(() => {
    if (started) prefetchTrickplayAt(msToTicks(progress.value));
  }, [started, prefetchTrickplayAt, progress]);

  return { trickPlayUrl, calculateTrickplayUrl, trickplayInfo, maxMs, max };
}

interface UsePlayerTimelineProps {
  item: BaseItemDto;
  progress: SharedValue<number>;
  max: SharedValue<number>;
  maxMs: number;
  playbackPosition: string | undefined;
}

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
