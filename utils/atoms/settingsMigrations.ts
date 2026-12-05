import { type StillWatchingPreset } from "@/constants/StillWatching";
import { stillWatchingPresetFromEpisodeCount } from "@/utils/stillWatching";
import type { Settings } from "./settings";
import { hasMeaningfulSettingValue } from "./settingsOverrides";

export const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

export type LegacySubtitleSettings = Partial<Settings> & {
  mpvSubtitleScale?: number;
  mpvSubtitleMarginY?: number;
  mpvSubtitleAlignX?: "left" | "center" | "right";
  mpvSubtitleAlignY?: "top" | "center" | "bottom";
  mpvSubtitleFontSize?: number;
  mpvSubtitleBackgroundEnabled?: boolean;
  mpvSubtitleBackgroundOpacity?: number;
};

export const migrateSubtitleSettings = (settings: LegacySubtitleSettings) => {
  let changed = false;

  if (isFiniteNumber(settings.mpvSubtitleScale)) {
    settings.subtitleSize = settings.mpvSubtitleScale;
    changed = true;
  } else if (
    isFiniteNumber(settings.subtitleSize) &&
    settings.subtitleSize >= 10
  ) {
    settings.subtitleSize = settings.subtitleSize / 100;
    changed = true;
  }

  if (isFiniteNumber(settings.mpvSubtitleMarginY)) {
    settings.subtitleMarginY = settings.mpvSubtitleMarginY;
    changed = true;
  }

  if (settings.mpvSubtitleAlignX) {
    settings.subtitleAlignX = settings.mpvSubtitleAlignX;
    changed = true;
  }

  if (settings.mpvSubtitleAlignY) {
    settings.subtitleAlignY = settings.mpvSubtitleAlignY;
    changed = true;
  }

  // Only an explicit true carries over; the old default false must not.
  if (settings.mpvSubtitleBackgroundEnabled === true) {
    settings.subtitleBackground = true;
    changed = true;

    if (isFiniteNumber(settings.mpvSubtitleBackgroundOpacity)) {
      settings.subtitleBackgroundOpacity =
        settings.mpvSubtitleBackgroundOpacity;
    }
  } else if (
    settings.subtitleBackgroundOpacity === undefined &&
    isFiniteNumber(settings.mpvSubtitleBackgroundOpacity)
  ) {
    settings.subtitleBackgroundOpacity = settings.mpvSubtitleBackgroundOpacity;
    changed = true;
  }

  const legacyKeys: Array<keyof LegacySubtitleSettings> = [
    "mpvSubtitleScale",
    "mpvSubtitleMarginY",
    "mpvSubtitleAlignX",
    "mpvSubtitleAlignY",
    "mpvSubtitleFontSize",
    "mpvSubtitleBackgroundEnabled",
    "mpvSubtitleBackgroundOpacity",
  ];

  for (const key of legacyKeys) {
    if (key in settings) {
      delete settings[key];
      changed = true;
    }
  }

  return changed;
};

/**
 * `maxAutoPlayEpisodeCount` → `stillWatchingPreset`, also on the plugin's
 * `{ locked, value }` answer. An unreadable value takes `fallback`, or is dropped.
 */
export const migrateStillWatchingSetting = (
  settings: Record<string, unknown>,
  unwrap: (value: unknown) => unknown = (value) => value,
  wrap: (preset: StillWatchingPreset, legacy: unknown) => unknown = (preset) =>
    preset,
  fallback: (legacy: unknown) => StillWatchingPreset | undefined = () =>
    undefined,
  isLocked: (value: unknown) => boolean = () => false,
): boolean => {
  if (!("maxAutoPlayEpisodeCount" in settings)) return false;
  const legacy = settings.maxAutoPlayEpisodeCount;
  delete settings.maxAutoPlayEpisodeCount;
  const preset =
    stillWatchingPresetFromEpisodeCount(unwrap(legacy)) ?? fallback(legacy);
  // The new name wins unless it is empty, or the old one is the admin's lock.
  const current = settings.stillWatchingPreset;
  const replace =
    (!hasMeaningfulSettingValue(unwrap(current)) &&
      !(isLocked(current) && !isLocked(legacy))) ||
    (isLocked(legacy) && !isLocked(current));
  if (preset && replace) {
    settings.stillWatchingPreset = wrap(preset, legacy);
  }
  return true;
};
