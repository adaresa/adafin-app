/**
 * How admin (plugin) settings combine with the user's own: locked pins a value,
 * unlocked only supplies a default. Types-only imports keep it unit-testable.
 */
import type { PluginLockableSettings, Settings } from "./settings";

export type AppliedPluginDefaults = Partial<Record<keyof Settings, unknown>>;

export type NormalizePluginValue = (
  key: keyof Settings,
  value: unknown,
) => unknown;

export const hasMeaningfulSettingValue = (value: unknown): boolean =>
  value !== undefined && value !== null && value !== "";

// Secrets: never in the app log, which users paste into bug reports.
export const SENSITIVE_SETTING_KEYS: ReadonlySet<keyof Settings> = new Set([
  "seerrApiKey",
  "openSubtitlesApiKey",
] as const);

// Settings belong to the device, so a seeded secret would outlive the account
// it was served to; secrets apply at read time only.
const NEVER_SEED_KEYS: ReadonlySet<keyof Settings> = new Set(
  SENSITIVE_SETTING_KEYS,
);

/**
 * Precedence: app defaults → unlocked plugin values → stored user values →
 * locked plugin values. An unlocked value only fills a key the user has no
 * meaningful value for; `updateSettings` backfills defaults into storage, so
 * "differs from the default" cannot tell a user's choice from untouched.
 */
export const resolveEffectiveSettings = (
  raw: Partial<Settings> | null,
  plugin: PluginLockableSettings | undefined,
  defaults: Settings,
  normalize: NormalizePluginValue,
): Settings => {
  const merged = { ...defaults, ...raw } as Record<string, unknown>;
  const unlockedFallbacks: Record<string, unknown> = {};
  const lockedOverrides: Record<string, unknown> = {};

  for (const [key, setting] of Object.entries(plugin ?? {})) {
    if (!setting) continue;
    const settingsKey = key as keyof Settings;
    const value = normalize(settingsKey, setting.value);

    if (setting.locked) {
      lockedOverrides[key] = value;
    } else if (
      !hasMeaningfulSettingValue(merged[key]) &&
      hasMeaningfulSettingValue(value)
    ) {
      unlockedFallbacks[key] = value;
    }
  }

  return { ...merged, ...unlockedFallbacks, ...lockedOverrides } as Settings;
};

/**
 * Unlocked plugin values still to seed. `applied` records what was last written,
 * so a user's later change is never reverted but a changed admin default is.
 */
export const pendingPluginDefaults = (
  plugin: PluginLockableSettings | undefined,
  applied: AppliedPluginDefaults,
  normalize: NormalizePluginValue,
): Partial<Settings> => {
  const pending: Record<string, unknown> = {};
  for (const [key, setting] of Object.entries(plugin ?? {})) {
    if (!setting || setting.locked) continue;
    const settingsKey = key as keyof Settings;
    if (NEVER_SEED_KEYS.has(settingsKey)) continue;
    const value = normalize(settingsKey, setting.value);
    if (!hasMeaningfulSettingValue(value)) continue;
    // Structural compare: object-typed settings ({ key, value }) are rebuilt by
    // normalize on every call, so reference equality would re-seed forever.
    if (JSON.stringify(applied[settingsKey]) === JSON.stringify(value)) {
      continue;
    }
    pending[key] = value;
  }
  return pending as Partial<Settings>;
};

/**
 * The overlay a plugin refresh writes plus the applied record, or null. The
 * caller merges it inside the settings write, not into a render-time snapshot:
 * the user may toggle settings while the refresh is in flight.
 */
export const pluginRefreshOverlay = (
  plugin: PluginLockableSettings | undefined,
  recorded: AppliedPluginDefaults,
  normalize: NormalizePluginValue,
): {
  overlay: Partial<Settings>;
  applied: AppliedPluginDefaults;
} | null => {
  // A record may still use the Jellyseerr names; read as is, its defaults
  // would be applied again.
  const applied = { ...recorded } as Record<string, unknown>;
  renameLegacySeerrSettings(applied);

  const pending = pendingPluginDefaults(plugin, applied, normalize);
  if (Object.keys(pending).length === 0) {
    return null;
  }
  return {
    overlay: pending,
    applied: { ...applied, ...pending },
  };
};

// [Jellyseerr-era name, current name]; the plugin still sends the old names.
const LEGACY_SEERR_SETTINGS = [
  ["jellyseerrServerUrl", "seerrServerUrl"],
  ["jellyseerrApiKey", "seerrApiKey"],
  ["autoLoginJellyseerr", "autoLoginSeerr"],
] as const;

/** Moves the user's Seerr settings to their new names. True if it moved one. */
export const renameLegacySeerrSettings = (
  stored: Record<string, unknown>,
): boolean => {
  let changed = false;
  for (const [legacy, current] of LEGACY_SEERR_SETTINGS) {
    if (!(legacy in stored)) continue;
    if (stored[current] === undefined) stored[current] = stored[legacy];
    delete stored[legacy];
    changed = true;
  }
  return changed;
};

/**
 * Seerr under the app's own names. The plugin sends both a `seerr` block and
 * flat jellyseerr* keys (older plugins only the latter): the block wins and the
 * flat keys fill what it leaves out.
 */
export const readIntegrationBlocks = (
  plugin: PluginLockableSettings | undefined,
): PluginLockableSettings | undefined => {
  // Typed, not checked: whatever a server sends under `settings` gets here.
  if (!plugin || typeof plugin !== "object" || Array.isArray(plugin)) {
    return undefined;
  }

  const sent = plugin as Record<string, unknown>;
  if (
    !("seerr" in sent) &&
    !LEGACY_SEERR_SETTINGS.some(([legacy]) => legacy in sent)
  ) {
    return plugin;
  }

  // The block has no lock of its own; each entry carries one.
  const { seerr: block, ...read } = sent;
  const inBlock =
    block && typeof block === "object"
      ? (block as Record<string, unknown>)
      : {};

  for (const [from, to] of [
    ["serverUrl", "seerrServerUrl"],
    ["apiKey", "seerrApiKey"],
    ["autoLogin", "autoLoginSeerr"],
  ] as const) {
    if (inBlock[from] !== undefined) read[to] = inBlock[from];
  }
  for (const [legacy, current] of LEGACY_SEERR_SETTINGS) {
    if (read[current] === undefined && read[legacy] !== undefined) {
      read[current] = read[legacy];
    }
    delete read[legacy];
  }

  return read as PluginLockableSettings;
};

/**
 * Drops seeded secrets and their applied entries. A stored copy that still
 * matches the record came from the plugin; one that differs is the user's own.
 */
export const dropSeededSecrets = (
  stored: Record<string, unknown>,
  applied: Record<string, unknown>,
): boolean => {
  let changed = false;
  for (const key of SENSITIVE_SETTING_KEYS) {
    if (!(key in applied)) continue;
    if (
      key in stored &&
      JSON.stringify(stored[key]) === JSON.stringify(applied[key])
    ) {
      delete stored[key];
    }
    delete applied[key];
    changed = true;
  }
  return changed;
};
