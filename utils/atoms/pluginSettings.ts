// storage.get and setAny come from the augmentation.
import "@/augmentations/mmkv";
import { REDACTED_PLACEHOLDER } from "@/constants/Privacy";
import { DEFAULT_STILL_WATCHING_PRESET } from "@/constants/StillWatching";
import { AUTO_BITRATE, PLAYBACK_BITRATES } from "@/utils/bitrate";
import { writeErrorLog, writeInfoLog } from "@/utils/log";
import { coerceStillWatchingPreset } from "@/utils/stillWatching";
import {
  PLUGIN_APPLIED_DEFAULTS_KEY,
  PLUGIN_SETTINGS_KEY,
} from "@/utils/storedSettings";
import { storage } from "../mmkv";
import {
  isFiniteNumber,
  migrateStillWatchingSetting,
} from "./settingsMigrations";
import {
  type AppliedPluginDefaults,
  hasMeaningfulSettingValue,
  readIntegrationBlocks,
  SENSITIVE_SETTING_KEYS,
} from "./settingsOverrides";
import {
  defaultValues,
  type Lockable,
  type PluginLockableSettings,
  type Settings,
} from "./settingsSchema";

/** The plugin may send object-typed settings as plain primitives: resolved to the option object. */
export const normalizePluginValue = (
  settingsKey: keyof Settings,
  value: unknown,
): unknown => {
  if (settingsKey === "subtitleSize" && isFiniteNumber(value) && value >= 10) {
    return value / 100;
  }

  // An unknown preset (or the old episode count) would silently turn the
  // prompt off; an empty value stays empty, not an admin's choice.
  if (settingsKey === "stillWatchingPreset") {
    return coerceStillWatchingPreset(value) ?? value;
  }

  if (typeof value !== "object" || value === null) {
    const defaultVal = defaultValues[settingsKey];
    if (
      typeof defaultVal === "object" &&
      defaultVal !== null &&
      "key" in defaultVal &&
      "value" in defaultVal
    ) {
      // defaultBitrate's keys are human-readable ("8 Mb/s"), not derivable
      // from the raw value; anything else takes String(value) as its key.
      if (settingsKey === "defaultBitrate") {
        // Jellyfin drops a null from the plugin's JSON, so no value means Auto.
        if (value === undefined || value === null) return AUTO_BITRATE;
        const match = PLAYBACK_BITRATES.find(
          (b) => b.key === value || b.value === value,
        );
        if (match) return match;
      }
      return { key: String(value), value };
    }
  }
  return value;
};

// Read first: only the app's own Seerr key name is on the list.
export const redactPluginSettings = (
  sent: PluginLockableSettings | undefined,
): PluginLockableSettings | undefined => {
  const settings = readIntegrationBlocks(sent);
  return (
    settings &&
    (Object.fromEntries(
      Object.entries(settings).map(([key, lockable]) => [
        key,
        SENSITIVE_SETTING_KEYS.has(key as keyof Settings) && lockable?.value
          ? { ...lockable, value: REDACTED_PLACEHOLDER }
          : lockable,
      ]),
    ) as PluginLockableSettings)
  );
};

// Dropped when another account signs in: the secrets, and the Seerr address a
// sign-in for the next account would send its password to.
const SIGN_IN_SETTING_KEYS: ReadonlySet<keyof Settings> = new Set([
  ...SENSITIVE_SETTING_KEYS,
  "seerrServerUrl",
]);

export const withoutSignIns = (
  sent: PluginLockableSettings | undefined,
): PluginLockableSettings | undefined => {
  const settings = readIntegrationBlocks(sent);
  return (
    settings &&
    (Object.fromEntries(
      Object.entries(settings).filter(
        ([key]) => !SIGN_IN_SETTING_KEYS.has(key as keyof Settings),
      ),
    ) as PluginLockableSettings)
  );
};

// The plugin still keys the hero switch as `showTVHeroCarousel`; without the
// alias an admin's lock would not hold.
export const migratePluginSettings = (
  sent: PluginLockableSettings | undefined,
): PluginLockableSettings | undefined => {
  const settings = readIntegrationBlocks(sent);
  if (!settings) {
    return settings;
  }
  const migrated = { ...settings } as Record<string, unknown>;
  // A lock on the old episode cap still locks the preset.
  migrateStillWatchingSetting(
    migrated,
    (lockable) => (lockable as Lockable<unknown> | undefined)?.value,
    (preset, lockable) => ({
      ...(lockable as Lockable<unknown>),
      value: preset,
    }),
    (lockable) =>
      (lockable as Lockable<unknown> | undefined)?.locked
        ? DEFAULT_STILL_WATCHING_PRESET
        : undefined,
    (lockable) => (lockable as Lockable<unknown> | undefined)?.locked === true,
  );
  // Empty is no choice: locked keeps the app default, unlocked supplies nothing.
  const preset = migrated.stillWatchingPreset as Lockable<unknown> | undefined;
  if (preset && !hasMeaningfulSettingValue(preset.value)) {
    if (preset.locked) {
      migrated.stillWatchingPreset = {
        ...preset,
        value: DEFAULT_STILL_WATCHING_PRESET,
      };
    } else {
      delete migrated.stillWatchingPreset;
    }
  }
  const legacy = migrated.showTVHeroCarousel;
  if (migrated.showHeroCarousel === undefined && legacy !== undefined) {
    migrated.showHeroCarousel = legacy;
  }
  return migrated as PluginLockableSettings;
};

export const loadPluginSettings = () => {
  try {
    return migratePluginSettings(
      storage.get<PluginLockableSettings>(PLUGIN_SETTINGS_KEY),
    );
  } catch (error) {
    // Without them the server admin's policy is not applied.
    writeErrorLog("Loading plugin settings failed", error);
    return undefined;
  }
};

/**
 * Undefined only when the server says there is nothing to apply; any other
 * failure rejects, so the caller never reads it as "no plugin".
 */
export const fetchPluginSettings = (api: {
  getStreamyfinPluginSettings: () => Promise<
    PluginLockableSettings | undefined
  >;
}): Promise<PluginLockableSettings | undefined> =>
  api.getStreamyfinPluginSettings().then((settings) => {
    if (settings) {
      writeInfoLog("Got plugin settings", redactPluginSettings(settings));
    }
    return migratePluginSettings(settings);
  });

export const loadAppliedPluginDefaults = (): AppliedPluginDefaults => {
  try {
    const applied =
      storage.get<AppliedPluginDefaults>(PLUGIN_APPLIED_DEFAULTS_KEY) ?? {};
    // Renamed, or an old-name default would be applied again.
    migrateStillWatchingSetting(applied as Record<string, unknown>);
    return applied;
  } catch {
    return {};
  }
};
