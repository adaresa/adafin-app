import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { useCallback, useEffect, useRef, useState } from "react";
import { NEXT_EPISODE_COUNTDOWN_MS } from "@/constants/Playback";
import { useSettings } from "@/utils/atoms/settings";
import {
  decideStillWatchingOnce,
  isStillWatchingDueAtEnd,
  peekStillWatchingDecision,
  previewStillWatchingDecision,
  releaseStillWatchingDecision,
} from "@/utils/stillWatching";
import { CONTROLS_CONSTANTS } from "../constants";

interface Params {
  item: BaseItemDto;
  nextItem: BaseItemDto | null | undefined;
  currentTime: number;
  remainingTime: number;
  maxMs: number;
  playbackSpeed: number;
  isOutroActive: boolean;
  hasContentAfterCredits: boolean;
  pause: () => void;
  /** The prompt is up. The caller's, as its controls make way for it. */
  stillWatchingVisible: boolean;
  setStillWatchingVisible: (visible: boolean) => void;
}

/** What the end of an episode brings: the next one's card, the prompt in its place, or neither. */
export const useNextEpisodeOffer = ({
  item,
  nextItem,
  currentTime,
  remainingTime,
  maxMs,
  playbackSpeed,
  isOutroActive,
  hasContentAfterCredits,
  pause,
  stillWatchingVisible,
  setStillWatchingVisible,
}: Params) => {
  const { settings } = useSettings();
  const autoPlayWanted = !!nextItem && settings.autoPlayNextEpisode !== false;
  // Until the first tick both times are 0, which is not the end.
  const clockStarted = currentTime > 0 || remainingTime > 0;
  const inCountdownWindow =
    clockStarted && remainingTime < NEXT_EPISODE_COUNTDOWN_MS;

  // "Still watching?" instead of autoplay. Armed only by a mid-playback tick:
  // right after an autoplay the times are the outgoing episode's.
  const stillWatchingArmedRef = useRef(false);
  // Decided once per window, kept with the session across a remount.
  const isDueNow = () =>
    isStillWatchingDueAtEnd({
      preset: settings.stillWatchingPreset,
      remainingMs: remainingTime,
      playbackRate: playbackSpeed,
      tracksInput: true,
    });
  const inDecisionWindow = isOutroActive || inCountdownWindow;
  const stillWatchingArmed = stillWatchingArmedRef.current;
  // Only read in render (it may be thrown away); the effect below takes it.
  const stillWatchingDue =
    !inDecisionWindow || !item.Id
      ? false
      : stillWatchingArmed
        ? previewStillWatchingDecision(item.Id, isDueNow)
        : (peekStillWatchingDecision(item.Id) ?? false);
  const stillWatchingRequired = autoPlayWanted && stillWatchingDue;

  // No deps on purpose: the window, the arming and the inputs move per render.
  useEffect(() => {
    if (!stillWatchingArmed || !item.Id) return;
    if (inDecisionWindow) {
      decideStillWatchingOnce(item.Id, isDueNow);
    } else {
      // Leaving the window (a seek back) lets go, so the end is judged again.
      releaseStillWatchingDecision(item.Id);
    }
  });

  // A shown prompt keeps the countdown away even once no longer due.
  const willShowNextEpisode =
    autoPlayWanted && !stillWatchingRequired && !stillWatchingVisible;

  // Credits metadata can be wrong: this path never advances on its own.
  const showNextEpisodeFromCredits =
    willShowNextEpisode && isOutroActive && !hasContentAfterCredits;

  const showNextEpisodeFromRemainingTime =
    willShowNextEpisode && inCountdownWindow;

  // Whoever turned the next episode down watches this one out.
  const [declinedNextFor, setDeclinedNextFor] = useState<string | null>(null);
  const showNextEpisode =
    (showNextEpisodeFromCredits || showNextEpisodeFromRemainingTime) &&
    declinedNextFor !== item.Id;
  const autoAdvanceNextEpisode = showNextEpisodeFromRemainingTime;

  useEffect(() => {
    stillWatchingArmedRef.current = false;
    setStillWatchingVisible(false);
  }, [item.Id, setStillWatchingVisible]);

  useEffect(() => {
    if (stillWatchingVisible || maxMs <= 0) {
      return;
    }
    if (
      currentTime > 0 &&
      remainingTime > CONTROLS_CONSTANTS.STILL_WATCHING_EOF_WINDOW_MS
    ) {
      stillWatchingArmedRef.current = true;
      return;
    }
    if (
      stillWatchingRequired &&
      // Or a real tick after a remount in the last moments, where arming cannot happen.
      (stillWatchingArmedRef.current ||
        (currentTime > 0 &&
          !!item.Id &&
          peekStillWatchingDecision(item.Id) === true)) &&
      remainingTime <= CONTROLS_CONSTANTS.STILL_WATCHING_EOF_WINDOW_MS
    ) {
      setStillWatchingVisible(true);
      pause();
    }
  }, [
    stillWatchingVisible,
    stillWatchingRequired,
    maxMs,
    currentTime,
    remainingTime,
    pause,
    item.Id,
    setStillWatchingVisible,
  ]);

  const declineNextEpisode = useCallback(
    () => setDeclinedNextFor(item.Id ?? null),
    [item.Id],
  );
  /** Before the player goes to another item: the times it reads next are still this one's. */
  const disarmStillWatching = useCallback(() => {
    stillWatchingArmedRef.current = false;
  }, []);

  return {
    willShowNextEpisode,
    showNextEpisode,
    autoAdvanceNextEpisode,
    declineNextEpisode,
    stillWatchingRequired,
    disarmStillWatching,
  };
};
