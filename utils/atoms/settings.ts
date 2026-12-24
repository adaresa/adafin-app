// storage.get (used at module load) comes from the augmentation.
import "@/augmentations/mmkv";
import { replaceEqualDeep } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { atom, useAtom, useAtomValue, useStore } from "jotai";
import { useCallback, useEffect } from "react";
import { apiAtom } from "@/utils/atoms/api";
import { capabilitySeerrUrlAtom } from "@/utils/capabilities/atoms";
import { withCapabilitySeerrUrl } from "@/utils/capabilities/seerr";
import { isExpectedError } from "@/utils/errors";
import { writeErrorLog } from "@/utils/log";
import {
  PLUGIN_APPLIED_DEFAULTS_KEY,
  PLUGIN_SETTINGS_KEY,
} from "@/utils/storedSettings";
import { storage } from "../mmkv";
import {
  fetchPluginSettings,
  loadAppliedPluginDefaults,
  loadPluginSettings,
  migratePluginSettings,
  normalizePluginValue,
  withoutSignIns,
} from "./pluginSettings";
import {
  pluginRefreshOverlay,
  resolveEffectiveSettings,
} from "./settingsOverrides";
import {
  defaultValues,
  type PluginLockableSettings,
  type Settings,
} from "./settingsSchema";
import { loadSettings, saveSettings } from "./settingsStorage";

export { fetchPluginSettings, redactPluginSettings } from "./pluginSettings";
export * from "./settingsSchema";
export * from "./videoPlayer";

export const settingsAtom = atom<Partial<Settings> | null>(null);

export const pluginSettingsAtom = atom<PluginLockableSettings | undefined>(
  loadPluginSettings(),
);

// For one setting, subscribe to this (or a selectAtom of it), not useSettings.
export const effectiveSettingsAtom = atom<Settings>((get) =>
  // The server's advertised Seerr URL fills the gap last.
  withCapabilitySeerrUrl(
    resolveEffectiveSettings(
      get(settingsAtom),
      get(pluginSettingsAtom),
      defaultValues,
      normalizePluginValue,
    ),
    get(capabilitySeerrUrlAtom),
  ),
);

export const useSettings = () => {
  const jotaiStore = useStore();
  const [_settings, setSettings] = useAtom(settingsAtom);
  const [pluginSettings, _setPluginSettings] = useAtom(pluginSettingsAtom);

  useEffect(() => {
    if (_settings === null) {
      const loadedSettings = loadSettings();
      setSettings(loadedSettings);
    }
  }, [_settings, setSettings]);

  const setPluginSettings = useCallback(
    (settings: PluginLockableSettings | undefined) => {
      const migrated = migratePluginSettings(settings);
      storage.setAny(PLUGIN_SETTINGS_KEY, migrated);
      // Fetched on every foreground and seldom changed: the same settings keep
      // their object, or every reader of the settings draws again.
      _setPluginSettings((current) => replaceEqualDeep(current, migrated));
    },
    [_setPluginSettings],
  );

  // At an account switch, before the next refresh, so Seerr sign-ins never use
  // the previous account's key or address.
  const forgetPluginSignIns = useCallback(() => {
    setPluginSettings(withoutSignIns(jotaiStore.get(pluginSettingsAtom)));
  }, [jotaiStore, setPluginSettings]);

  const refreshStreamyfinPluginSettings = useCallback(
    async ({ atSignIn = false }: { atSignIn?: boolean } = {}) => {
      // Read when called: a sign-in refreshes before a render passes the new api.
      const api = jotaiStore.get(apiAtom);
      if (!api) {
        return;
      }
      // Only for the session that asked, or the previous user's settings reach
      // the next. By token: the same session's api object is rebuilt.
      const stillCurrent = () => {
        const current = jotaiStore.get(apiAtom);
        return !!current && current.accessToken === api.accessToken;
      };
      let newPluginSettings: PluginLockableSettings | undefined;
      try {
        newPluginSettings = await fetchPluginSettings(api);
      } catch (error) {
        // What is stored stands: this runs on every foreground, often offline.
        // Expected failures stay quiet; anything else is reported.
        if (!isAxiosError(error) && !isExpectedError(error)) {
          writeErrorLog("Refreshing plugin settings failed", error);
        }
        // Except at a sign-in: what is stored is the previous account's.
        if (atSignIn && stillCurrent()) {
          setPluginSettings(undefined);
        }
        return undefined;
      }
      if (!stillCurrent()) {
        return undefined;
      }
      setPluginSettings(newPluginSettings);

      // Merged at apply time, not into the render snapshot: the user may be
      // changing settings meanwhile.
      if (newPluginSettings) {
        setSettings((currentSettings) => {
          if (!currentSettings) return currentSettings;

          const applied = loadAppliedPluginDefaults();
          const result = pluginRefreshOverlay(
            newPluginSettings,
            applied,
            normalizePluginValue,
          );
          if (!result) return currentSettings;

          const newSettings = {
            ...defaultValues,
            ...currentSettings,
            ...result.overlay,
          } as Settings;
          saveSettings(newSettings);
          storage.setAny(PLUGIN_APPLIED_DEFAULTS_KEY, result.applied);
          return newSettings;
        });
      }

      return newPluginSettings;
    },
    [jotaiStore, setPluginSettings, setSettings],
  );

  const updateSettings = (update: Partial<Settings>) => {
    // Locks hold at write time too, or a pinned value resurfaces once unlocked.
    const sanitizedUpdate = Object.fromEntries(
      Object.entries(update).filter(
        ([key]) => pluginSettings?.[key as keyof Settings]?.locked !== true,
      ),
    ) as Partial<Settings>;

    if (Object.keys(sanitizedUpdate).length === 0) return;

    setSettings((currentSettings) => {
      if (!currentSettings) return currentSettings;

      const requestedKeys = Object.keys(sanitizedUpdate) as Array<
        keyof Settings
      >;
      const changedKeys = requestedKeys.filter(
        (key) => !Object.is(currentSettings[key], sanitizedUpdate[key]),
      );
      if (changedKeys.length === 0) return currentSettings;

      const newSettings = {
        ...defaultValues,
        ...currentSettings,
        ...sanitizedUpdate,
      } as Settings;
      saveSettings(newSettings);
      return newSettings;
    });
  };

  const settings = useAtomValue(effectiveSettingsAtom);

  return {
    settings,
    updateSettings,
    pluginSettings,
    setPluginSettings,
    forgetPluginSignIns,
    refreshStreamyfinPluginSettings,
  };
};
