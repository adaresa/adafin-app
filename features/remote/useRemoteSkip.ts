import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { NEXT_EPISODE_COUNTDOWN_MS } from "@/constants/Playback";
import { useMediaSegments } from "@/hooks/useMediaSegments";
import { apiAtom } from "@/utils/atoms/api";
import { useSettings } from "@/utils/atoms/settings";
import { SEGMENT_SKIP_KEY, useSegments } from "@/utils/segments";
import { msToTicks, ticksToMs } from "@/utils/time";
import type { Remote } from "./useRemote";

const noop = () => {};

export interface RemoteSkip {
  /** This video has something to skip somewhere, so there is a place kept for the button. */
  expected: boolean;
  /** What the TV offers at this moment. */
  offer: { label: string; onPress: () => void } | null;
}

/** The TV's own skip and next episode buttons, by the same rules, worked out here from where it is. */
export const useRemoteSkip = (remote: Remote, hasNext: boolean): RemoteSkip => {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const { settings } = useSettings();
  const { can, busy, playback, session } = remote;
  const { data: segments } = useSegments(
    can.skip ? (session.NowPlayingItem.Id ?? "") : "",
    false,
    undefined,
    api,
  );
  const positionMs = ticksToMs(playback.positionTicks);
  const durationMs = ticksToMs(playback.durationTicks);
  const { activeSegment, hasContentAfterCredits } = useMediaSegments({
    segments,
    currentTime: positionMs,
    maxMs: durationMs,
    seek: (ms) => remote.seekTo(msToTicks(ms)),
    play: noop,
    // Skipping by itself is the TV's to do: two seeks would fight.
    isPlaying: false,
  });

  const nextWanted =
    can.episodes && hasNext && settings.autoPlayNextEpisode !== false;
  const expected =
    can.skip &&
    (nextWanted ||
      Object.values(segments ?? {}).some((bucket) => bucket.length > 0));
  if (!can.skip || busy) return { expected, offer: null };

  const atEnd =
    durationMs > 0 && durationMs - positionMs < NEXT_EPISODE_COUNTDOWN_MS;
  const inLastCredits =
    activeSegment?.type === "Outro" && !hasContentAfterCredits;
  if (nextWanted && (atEnd || inLastCredits)) {
    return {
      expected,
      offer: { label: t("player.next_episode"), onPress: remote.next },
    };
  }
  return {
    expected,
    offer: activeSegment && {
      label: t(SEGMENT_SKIP_KEY[activeSegment.type]),
      onPress: () => activeSegment.skipSegment(),
    },
  };
};
