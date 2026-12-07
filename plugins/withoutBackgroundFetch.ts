import { type ConfigPlugin, withInfoPlist } from "expo/config-plugins";

/**
 * Drops the `fetch` background mode that expo-task-manager's plugin always
 * adds. The app's only background task runs through expo-background-task
 * (BGProcessing, the `processing` mode), and App Review expects every declared
 * mode to be used.
 *
 * Prebuild applies expo-task-manager's plugin after the app's own, and Info.plist
 * mods run newest first, so this one runs after it wherever it sits in the list.
 */
const withoutBackgroundFetch: ConfigPlugin = (config) =>
  withInfoPlist(config, (mod) => {
    const modes = mod.modResults.UIBackgroundModes;
    if (Array.isArray(modes)) {
      const kept = modes.filter((mode) => mode !== "fetch");
      if (kept.length > 0) mod.modResults.UIBackgroundModes = kept;
      else delete mod.modResults.UIBackgroundModes;
    }
    return mod;
  });

export default withoutBackgroundFetch;
