import {
  DEFAULT_STILL_WATCHING_PRESET,
  STILL_WATCHING_PRESET_ORDER,
  type StillWatchingPreset,
  StillWatchingPresets,
  type StillWatchingThresholds,
} from "@/constants/StillWatching";
import { hasMeaningfulSettingValue } from "@/utils/atoms/settingsOverrides";

const MS_PER_MINUTE = 60_000;

const isStillWatchingPreset = (value: unknown): value is StillWatchingPreset =>
  STILL_WATCHING_PRESET_ORDER.includes(value as StillWatchingPreset);

/** The old episode count or a preset from a newer build maps to the nearest known one. */
export const coerceStillWatchingPreset = (
  value: unknown,
): StillWatchingPreset | undefined => {
  if (isStillWatchingPreset(value)) return value;
  if (!hasMeaningfulSettingValue(value)) return undefined;
  if (typeof value === "boolean") return value ? "default" : "disabled";
  if (typeof value === "string") {
    // A server may spell them its own way ("VeryLong", "Disabled", "off").
    const spelled = value.trim().toLowerCase();
    if (["off", "none", "no", "never", "false"].includes(spelled)) {
      return "disabled";
    }
    const known = STILL_WATCHING_PRESET_ORDER.find(
      (preset) => preset.toLowerCase() === spelled,
    );
    if (known) return known;
  }
  return (
    stillWatchingPresetFromEpisodeCount(value) ?? DEFAULT_STILL_WATCHING_PRESET
  );
};

export const getStillWatchingThresholds = (
  preset: StillWatchingPreset | undefined,
): StillWatchingThresholds | null => {
  const known = coerceStillWatchingPreset(preset);
  return known && known !== "disabled" ? StillWatchingPresets[known] : null;
};

export type StillWatchingGateInput = {
  thresholds: StillWatchingThresholds | null;
  playedCount: number;
  sessionDurationMs: number;
  /** Undefined where the player cannot report input to JS (the native chrome). */
  idleMs?: number;
};

/**
 * jellyfin-web 12's rule:
 * `sessionDuration >= duration && (idleTime >= duration || playedCount >= count)`.
 */
export const isStillWatchingDue = ({
  thresholds,
  playedCount,
  sessionDurationMs,
  idleMs,
}: StillWatchingGateInput): boolean => {
  if (!thresholds) return false;
  const durationMs = thresholds.minutes * MS_PER_MINUTE;
  // Written so a NaN duration (a missing position) fails the gate too.
  if (!(sessionDurationMs >= durationMs)) return false;
  if (idleMs !== undefined && idleMs >= durationMs) return true;
  return playedCount >= thresholds.episodes;
};

/** The old `maxAutoPlayEpisodeCount` (`{ key, value }`, or a bare number from the plugin) to the first preset that covers it. */
export const stillWatchingPresetFromEpisodeCount = (
  legacy: unknown,
): StillWatchingPreset | undefined => {
  const raw =
    typeof legacy === "object" && legacy !== null && "value" in legacy
      ? (legacy as { value: unknown }).value
      : legacy;
  const count =
    typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
  if (typeof count !== "number" || !Number.isFinite(count)) return undefined;
  if (count <= 0) return "disabled";
  const presets = STILL_WATCHING_PRESET_ORDER.filter(
    (preset): preset is Exclude<StillWatchingPreset, "disabled"> =>
      preset !== "disabled",
  );
  return (
    presets.find((preset) => StillWatchingPresets[preset].episodes >= count) ??
    presets[presets.length - 1]
  );
};

// In memory like jellyfin-web's: after a restart the viewer starts the next play, which resets it.
const session = {
  startMs: Date.now(),
  lastInputMs: Date.now(),
  playedCount: 0,
  // Tells a stream swap of an episode from a new play of it.
  epoch: 0,
};

/** Every play the viewer starts calls this, "Continue watching" included; autoplay never does. */
export const resetStillWatchingSession = (nowMs: number = Date.now()) => {
  session.startMs = nowMs;
  session.lastInputMs = nowMs;
  session.playedCount = 0;
  session.epoch += 1;
};

export const markStillWatchingInput = (nowMs: number = Date.now()) => {
  session.lastInputMs = nowMs;
};

export const recordStillWatchingAutoplay = () => {
  session.playedCount += 1;
  session.epoch += 1;
};

/** The next episode failed to load: the viewer is still on the one that ended. */
export const revertStillWatchingAutoplay = () => {
  session.playedCount = Math.max(0, session.playedCount - 1);
  session.epoch += 1;
};

let decision: { key: string; due: boolean; inputMs: number } | null = null;

/**
 * Reused while the episode plays, stream swaps included: native only gets a
 * snapshot, so a later change could race its countdown. An input retakes a
 * "due" decision (the idle rule), never a "not due" one.
 */
export const decideStillWatchingOnce = (
  itemId: string,
  decide: () => boolean,
): boolean => {
  const key = decisionKey(itemId);
  if (isDecisionStale(key)) {
    decision = { key, due: decide(), inputMs: session.lastInputMs };
  }
  return decision?.due === true;
};

/** For a render, which React may throw away: it must not take the decision. */
export const previewStillWatchingDecision = (
  itemId: string,
  decide: () => boolean,
): boolean =>
  isDecisionStale(decisionKey(itemId)) ? decide() : decision?.due === true;

const decisionKey = (itemId: string) => `${session.epoch}:${itemId}`;

const isDecisionStale = (key: string) =>
  decision?.key !== key ||
  (decision.due && session.lastInputMs > decision.inputMs);

export const peekStillWatchingDecision = (
  itemId: string,
): boolean | undefined =>
  decision?.key === decisionKey(itemId) ? decision.due : undefined;

export const releaseStillWatchingDecision = (itemId: string) => {
  if (decision?.key === decisionKey(itemId)) decision = null;
};

/** Judged at the projected end, where the prompt takes autoplay's place. */
export const isStillWatchingDueAtEnd = ({
  preset,
  remainingMs,
  playbackRate = 1,
  tracksInput,
  nowMs = Date.now(),
}: {
  preset: StillWatchingPreset | undefined;
  /** Media time, not wall-clock. */
  remainingMs: number;
  playbackRate?: number;
  tracksInput: boolean;
  nowMs?: number;
}): boolean => {
  const rate = playbackRate > 0 ? playbackRate : 1;
  const atMs = nowMs + Math.max(0, remainingMs) / rate;
  return isStillWatchingDue({
    thresholds: getStillWatchingThresholds(preset),
    playedCount: session.playedCount,
    sessionDurationMs: atMs - session.startMs,
    idleMs: tracksInput ? atMs - session.lastInputMs : undefined,
  });
};
