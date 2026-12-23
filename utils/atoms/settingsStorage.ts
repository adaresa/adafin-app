import { writeErrorLog } from "@/utils/log";
import {
  PLUGIN_APPLIED_DEFAULTS_KEY,
  readStoredSettings,
  SETTINGS_KEY,
} from "@/utils/storedSettings";
import { storage } from "../mmkv";
import { loadAppliedPluginDefaults } from "./pluginSettings";
import {
  type LegacySubtitleSettings,
  migrateStillWatchingSetting,
  migrateSubtitleSettings,
} from "./settingsMigrations";
import {
  dropSeededSecrets,
  renameLegacySeerrSettings,
} from "./settingsOverrides";
import type { Settings } from "./settingsSchema";

const FRAME_RATE_DEFAULT_KEY = "matchRefreshRateDefaultsOn";

/** The stored settings, migrated, and written back when a migration changed them. */
export const loadSettings = (): Partial<Settings> => {
  const stored = readStoredSettings() as LegacySubtitleSettings & {
    showTVHeroCarousel?: boolean;
    maxAutoPlayEpisodeCount?: unknown;
  };
  let changed = migrateSubtitleSettings(stored);

  // The TV-only hero switch now covers every platform; off stays off.
  if (
    stored.showHeroCarousel === undefined &&
    stored.showTVHeroCarousel !== undefined
  ) {
    stored.showHeroCarousel = stored.showTVHeroCarousel;
    changed = true;
  }
  if ("showTVHeroCarousel" in stored) {
    delete stored.showTVHeroCarousel;
    changed = true;
  }

  if (migrateStillWatchingSetting(stored as Record<string, unknown>)) {
    changed = true;
  }
  if ("autoPlayEpisodeCount" in stored) {
    delete (stored as Record<string, unknown>).autoPlayEpisodeCount;
    changed = true;
  }

  // Every save writes the defaults too, so the old one, off, looks like a choice. Nobody made it:
  // no TV app before this offered the switch with its usual player.
  if (!storage.getBoolean(FRAME_RATE_DEFAULT_KEY)) {
    storage.set(FRAME_RATE_DEFAULT_KEY, true);
    if (stored.matchRefreshRate === false) {
      delete stored.matchRefreshRate;
      changed = true;
    }
  }

  // Seerr's settings were stored under their Jellyseerr names.
  if (renameLegacySeerrSettings(stored as Record<string, unknown>)) {
    changed = true;
  }

  // Seeded plugin secrets would stay for every later account.
  const applied = { ...loadAppliedPluginDefaults() } as Record<string, unknown>;
  renameLegacySeerrSettings(applied);
  if (dropSeededSecrets(stored as Record<string, unknown>, applied)) {
    storage.setAny(PLUGIN_APPLIED_DEFAULTS_KEY, applied);
    changed = true;
  }

  if (changed) {
    storage.set(SETTINGS_KEY, JSON.stringify(stored));
  }
  return stored;
};

const EXCLUDE_FROM_SAVE = ["home"];

export const saveSettings = (settings: Settings) => {
  try {
    const persistedSettings = { ...settings };
    for (const key of Object.keys(persistedSettings)) {
      if (EXCLUDE_FROM_SAVE.includes(key)) {
        delete persistedSettings[key as keyof Settings];
      }
    }
    const jsonValue = JSON.stringify(persistedSettings);
    storage.set(SETTINGS_KEY, jsonValue);
  } catch (error) {
    // Otherwise the user's change is lost without a trace.
    writeErrorLog("Saving settings failed", error);
  }
};
