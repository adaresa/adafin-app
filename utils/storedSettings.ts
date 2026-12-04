import { writeErrorLog } from "@/utils/log";
import { storage } from "@/utils/mmkv";

// Shared by early startup (before Jotai hydrates) and the settings atoms, so
// both parse storage the same way.
export const SETTINGS_KEY = "settings";
export const PLUGIN_SETTINGS_KEY = "STREAMYFIN_PLUGIN_SETTINGS";
export const PLUGIN_APPLIED_DEFAULTS_KEY = "STREAMYFIN_PLUGIN_APPLIED_DEFAULTS";

// A corrupt blob resets every setting, so log it once per blob per session.
let reportedCorruptSettings = false;
let reportedCorruptPluginSettings = false;

export const readStoredSettings = (): Record<string, unknown> => {
  try {
    const json = storage.getString(SETTINGS_KEY);
    return json ? JSON.parse(json) : {};
  } catch (error) {
    if (!reportedCorruptSettings) {
      reportedCorruptSettings = true;
      writeErrorLog("Stored settings blob failed to parse", error);
    }
    return {};
  }
};

const readStoredPluginSettings = (): Record<
  string,
  { locked?: boolean; value?: unknown } | undefined
> => {
  try {
    const json = storage.getString(PLUGIN_SETTINGS_KEY);
    return json ? JSON.parse(json) : {};
  } catch (error) {
    if (!reportedCorruptPluginSettings) {
      reportedCorruptPluginSettings = true;
      writeErrorLog("Stored plugin-settings blob failed to parse", error);
    }
    return {};
  }
};

/**
 * The app language before the atoms hydrate (locked, user, plugin default, as
 * resolveEffectiveSettings). The first requests carry it as Accept-Language,
 * which a Jellyfin 12 server answers in.
 */
export const readStoredAppLanguage = (): string | undefined => {
  const own = readStoredSettings().preferedLanguage;
  const plugin = readStoredPluginSettings().preferedLanguage;
  const language = plugin?.locked ? plugin.value : own || plugin?.value;
  return typeof language === "string" && language ? language : undefined;
};
