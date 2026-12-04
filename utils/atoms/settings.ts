// pluginSettingsAtom reads the stored plugin settings with storage.get while
// this module loads; the augmentation adds that method.
import "@/augmentations/mmkv";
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
// Which player plays, for the importers of the settings.
export * from "./videoPlayer";

export const settingsAtom = atom<Partial<Settings> | null>(null);

export const pluginSettingsAtom = atom<PluginLockableSettings | undefined>(
  loadPluginSettings(),
);

/**
 * `useSettings().settings` as an atom. A component needing one setting
 * subscribes to this (or a `selectAtom` of it) instead of `useSettings`, which
 * also brings the mutation helpers and a load effect.
 */
export const effectiveSettingsAtom = atom<Settings>((get) =>
  // Adafin: the server's advertised Seerr URL fills the gap last.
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
      _setPluginSettings(migrated);
    },
    [_setPluginSettings],
  );

  // At an account switch, before the next account's refresh, or the Seerr
  // sign-ins would run for it with the previous one's key or toward its Seerr.
  // The locks stay until that refresh replaces them.
  const forgetPluginSignIns = useCallback(() => {
    setPluginSettings(withoutSignIns(jotaiStore.get(pluginSettingsAtom)));
  }, [jotaiStore, setPluginSettings]);

  const refreshStreamyfinPluginSettings = useCallback(
    async ({ atSignIn = false }: { atSignIn?: boolean } = {}) => {
      // Read when called: a sign-in sets the new api and refreshes before a
      // render hands this callback the new one.
      const api = jotaiStore.get(apiAtom);
      if (!api) {
        return;
      }
      // The answer belongs to the session that asked; written after a sign-out
      // or switch it would hand the previous user's settings, credentials
      // included, to the next. Compared by token, not object: the same
      // session's api is rebuilt at launch and when the address changes.
      const stillCurrent = () => {
        const current = jotaiStore.get(apiAtom);
        return !!current && current.accessToken === api.accessToken;
      };
      let newPluginSettings: PluginLockableSettings | undefined;
      try {
        newPluginSettings = await fetchPluginSettings(api);
      } catch (error) {
        // No answer about the plugin, so what is stored stands: this runs on
        // every return to the foreground, often before the network is back,
        // and clearing dropped the admin's locks and the plugin's tabs.
        // HTTP failures and answers that are not the plugin's (marked expected)
        // stay quiet; anything else broke reading a real answer and would fail
        // on every refresh without a trace.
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

      // Merged into the atom's value at apply time, not the render snapshot:
      // the user can be changing settings meanwhile (the intro sheet is up
      // during first-run login), and the snapshot resurrected what they wrote.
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
    // Admin locks hold at write time too: a control left enabled must not
    // store a pinned value that would resurface once unlocked.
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
