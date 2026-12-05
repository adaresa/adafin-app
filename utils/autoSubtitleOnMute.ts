import { SUBTITLES_OFF } from "../features/player/subtitleIndex";
import type {
  AutoSubtitlePick,
  AutoSubtitleTrackIdentity,
} from "./jellyfin/subtitleUtils";
import { sameSubtitleTrack } from "./jellyfin/subtitleUtils";

export type AutoSubtitleState = {
  /** Index this feature switched on, null when it did not act. */
  appliedIndex: number | null;
  appliedTrack: AutoSubtitleTrackIdentity | null;
  /** The user picked a subtitle after we acted: hands off until the next item. */
  released: boolean;
  /**
   * Our track, carried to the next episode while still muted, so unmute can
   * still turn it off. An identity, not an index: the carry-over matches by
   * language, so the track often lands on another `MediaStream.Index`.
   */
  carriedTrack: AutoSubtitleTrackIdentity | null;
};

export type AutoSubtitleAction =
  | { kind: "none" }
  | { kind: "apply"; index: number }
  | { kind: "revert" }
  | { kind: "notice"; reason: "restart-required" | "none" };

export const INITIAL_AUTO_SUBTITLE_STATE: AutoSubtitleState = {
  appliedIndex: null,
  appliedTrack: null,
  released: false,
  carriedTrack: null,
};

export const carryAutoSubtitleState = (
  state: AutoSubtitleState,
  { isMuted }: { isMuted: boolean },
): AutoSubtitleState => ({
  appliedIndex: null,
  appliedTrack: null,
  released: false,
  carriedTrack:
    isMuted && state.appliedIndex !== null && !state.released
      ? state.appliedTrack
      : null,
});

type Resolution = { action: AutoSubtitleAction; state: AutoSubtitleState };

const nothing = (state: AutoSubtitleState): Resolution => ({
  action: { kind: "none" },
  state,
});

const resolveSteady = (
  state: AutoSubtitleState,
  isMuted: boolean,
  currentSubtitleIndex: number,
  currentTrack: AutoSubtitleTrackIdentity | null,
): Resolution => {
  // The user overrode our choice: hands off until the next item.
  if (
    state.appliedIndex !== null &&
    currentSubtitleIndex !== state.appliedIndex
  ) {
    return nothing({ ...INITIAL_AUTO_SUBTITLE_STATE, released: true });
  }

  // Sound came back on a new item before the carried track was adopted, so no
  // mute transition will undo it.
  if (!isMuted && state.carriedTrack) {
    const stillOurs =
      currentSubtitleIndex !== SUBTITLES_OFF &&
      sameSubtitleTrack(currentTrack, state.carriedTrack);
    return {
      action: stillOurs ? { kind: "revert" } : { kind: "none" },
      state: INITIAL_AUTO_SUBTITLE_STATE,
    };
  }

  return nothing(state);
};

const resolveOnMute = (
  state: AutoSubtitleState,
  currentSubtitleIndex: number,
  currentTrack: AutoSubtitleTrackIdentity | null,
  pick: () => AutoSubtitlePick,
): Resolution => {
  if (currentSubtitleIndex !== SUBTITLES_OFF) {
    // Adopt our carried track so unmute still turns it off; anything else is the user's.
    return state.carriedTrack &&
      sameSubtitleTrack(currentTrack, state.carriedTrack)
      ? nothing({
          appliedIndex: currentSubtitleIndex,
          appliedTrack: currentTrack,
          released: false,
          carriedTrack: null,
        })
      : nothing(state);
  }

  const picked = pick();
  if (picked.index === null) {
    return { action: { kind: "notice", reason: picked.reason }, state };
  }
  return {
    action: { kind: "apply", index: picked.index },
    state: {
      appliedIndex: picked.index,
      appliedTrack: picked.track,
      released: false,
      carriedTrack: null,
    },
  };
};

const resolveOnUnmute = (
  state: AutoSubtitleState,
  currentSubtitleIndex: number,
): Resolution => ({
  action:
    state.appliedIndex !== null && currentSubtitleIndex === state.appliedIndex
      ? { kind: "revert" }
      : { kind: "none" },
  state: INITIAL_AUTO_SUBTITLE_STATE,
});

/** Pure, so the JS controls and the native player share one tested policy. */
export const resolveAutoSubtitleAction = (params: {
  state: AutoSubtitleState;
  isMuted: boolean;
  wasMuted: boolean;
  currentSubtitleIndex: number;
  currentTrack: AutoSubtitleTrackIdentity | null;
  pick: () => AutoSubtitlePick;
}): Resolution => {
  const { state, isMuted, wasMuted, currentSubtitleIndex, currentTrack, pick } =
    params;

  if (state.released) return nothing(state);
  if (isMuted === wasMuted) {
    return resolveSteady(state, isMuted, currentSubtitleIndex, currentTrack);
  }
  return isMuted
    ? resolveOnMute(state, currentSubtitleIndex, currentTrack, pick)
    : resolveOnUnmute(state, currentSubtitleIndex);
};
