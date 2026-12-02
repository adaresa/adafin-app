/**
 * Sends queued reading progress while the app is in the background, where
 * the system allows it (app-v1-spec §2.7): expo-background-task, as upstream
 * uses for its session badge. The system decides when it runs (at least
 * MANHWA_PROGRESS_TASK_INTERVAL_MINUTES apart, never guaranteed); foreground,
 * reconnect and a new session flush as well, so this only shortens the wait.
 *
 * The task must be defined when the JavaScript bundle loads, before the
 * system can wake the app for it, so `app/_layout.tsx` imports this file.
 */
import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";
import {
  MANHWA_PROGRESS_TASK,
  MANHWA_PROGRESS_TASK_INTERVAL_MINUTES,
} from "@/constants/Manhwa";
import { writeInfoLog } from "@/utils/log";
import { flushProgressInBackground } from "./progressSync";

if (!Platform.isTV) {
  TaskManager.defineTask(MANHWA_PROGRESS_TASK, async () => {
    try {
      return (await flushProgressInBackground())
        ? BackgroundTask.BackgroundTaskResult.Success
        : BackgroundTask.BackgroundTaskResult.Failed;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

let registering: Promise<void> | null = null;

/** Asks the system for the periodic run; once per process is enough. */
export const registerProgressTask = (): Promise<void> => {
  if (Platform.isTV) return Promise.resolve();
  registering ??= (async () => {
    try {
      if (await TaskManager.isTaskRegisteredAsync(MANHWA_PROGRESS_TASK)) {
        return;
      }
      await BackgroundTask.registerTaskAsync(MANHWA_PROGRESS_TASK, {
        minimumInterval: MANHWA_PROGRESS_TASK_INTERVAL_MINUTES,
      });
    } catch {
      // Not critical: foreground and reconnect still flush.
      writeInfoLog("Manhwa progress background task not registered");
    }
  })();
  return registering;
};
