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

/** The stored settings, migrated, and written back when a migration changed them. */
export const loadSettings = (): Partial<Settings> => {
  const stored = readStoredSettings() as LegacySubtitleSettings & {
    showTVHeroCarousel?: boolean;
    maxAutoPlayEpisodeCount?: unknown;
  };
  let changed = migrateSubtitleSettings(stored);

  // The TV-only hero switch became the one switch for every platform; a hero
  // someone turned off stays off.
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

  // The episode cap became jellyfin-web 12's "Still watching?" presets; the
  // count now lives with the in-memory session.
  if (migrateStillWatchingSetting(stored as Record<string, unknown>)) {
    changed = true;
  }
  if ("autoPlayEpisodeCount" in stored) {
    delete (stored as Record<string, unknown>).autoPlayEpisodeCount;
    changed = true;
  }

  // Seerr's settings were stored under their Jellyseerr names.
  if (renameLegacySeerrSettings(stored as Record<string, unknown>)) {
    changed = true;
  }

  // An earlier build seeded the plugin's secrets here, where they stayed for
  // every later account. The record of what was seeded uses the same names.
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
