// Over-the-air updates (EAS Update). An EAS build with a channel (preview,
// production, tv) checks when it starts and each time it comes back to the
// foreground, downloads in the background, and runs the new update from the
// next cold start. The native side checks only during error recovery
// (app.json `checkAutomatically`), so every regular check is made here.
//
// Builds without a channel never check: development builds, Apple TV and
// local Gradle or Xcode builds (the "local" variant among them), which run
// the JavaScript they were built with.
import * as Updates from "expo-updates";
import { writeErrorLog, writeInfoLog } from "@/utils/log";

/** A foreground return checks again only this long after a check that worked. */
export const RECHECK_AFTER_MS = 15 * 60 * 1000;

/** Whether this build takes updates from a channel. */
export const updatesActive = (): boolean =>
  !__DEV__ && Updates.isEnabled && !!Updates.channel;

let running: Promise<void> | null = null;
let lastCheckAt = 0;

/**
 * Checks the channel and downloads a newer update, never reloading. Errors
 * (offline, server down) are logged and dropped: the app keeps running what
 * it has. `force` skips the foreground wait.
 */
export const checkForUpdate = (force = false): Promise<void> => {
  if (!updatesActive()) return Promise.resolve();
  if (running) return running;
  if (!force && Date.now() - lastCheckAt < RECHECK_AFTER_MS) {
    return Promise.resolve();
  }
  lastCheckAt = Date.now();
  running = (async () => {
    try {
      const check = await Updates.checkForUpdateAsync();
      if (!check.isAvailable) return;
      const result = await Updates.fetchUpdateAsync();
      if (result.isNew) {
        writeInfoLog("Update downloaded, it runs from the next start", {
          updateId: result.manifest?.id,
        });
      }
    } catch (error) {
      // Offline or the server down: the next foreground return tries again.
      lastCheckAt = 0;
      writeErrorLog("Update check failed", {
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      running = null;
    }
  })();
  return running;
};

/** Restarts into a downloaded update. */
export const restartIntoUpdate = (): Promise<void> =>
  Updates.reloadAsync().catch((error: unknown) => {
    writeErrorLog("Restart into update failed", {
      message: error instanceof Error ? error.message : String(error),
    });
  });

export interface RunningUpdate {
  /** "off": the build takes no updates; "embedded": the code it was built with. */
  kind: "off" | "embedded" | "update";
  /** The update id's first 8 characters. */
  id: string | null;
  createdAt: Date | null;
  channel: string | null;
  /** The runtime version's first 8 characters (a fingerprint hash). */
  runtime: string | null;
}

const short = (value: string | null | undefined) =>
  value ? value.slice(0, 8) : null;

/** What this app is running, for Settings → About. */
export const runningUpdate = (): RunningUpdate => {
  const channel = Updates.channel || null;
  const runtime = short(Updates.runtimeVersion);
  if (!updatesActive()) {
    return { kind: "off", id: null, createdAt: null, channel, runtime };
  }
  if (Updates.isEmbeddedLaunch) {
    return { kind: "embedded", id: null, createdAt: null, channel, runtime };
  }
  return {
    kind: "update",
    id: short(Updates.updateId),
    createdAt: Updates.createdAt ?? null,
    channel,
    runtime,
  };
};

/** For tests: forget the last check. */
export const resetUpdateChecks = () => {
  running = null;
  lastCheckAt = 0;
};
