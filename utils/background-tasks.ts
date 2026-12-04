import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";
import {
  SESSIONS_TASK_INTERVAL_KEY,
  SESSIONS_TASK_INTERVAL_MINUTES,
} from "@/constants/Notifications";
import { writeErrorLog } from "@/utils/log";
import { storage } from "@/utils/mmkv";

const BackgroundTaskModule = !Platform.isTV ? BackgroundTask : null;

export const BACKGROUND_FETCH_TASK = "background-fetch";
export const BACKGROUND_FETCH_TASK_SESSIONS = "background-fetch-sessions";

// Serialized: a slow earlier call would otherwise land after a later opposite one.
let sessionsTaskChain: Promise<unknown> = Promise.resolve();
const enqueueSessionsTask = (op: () => Promise<boolean>): Promise<boolean> => {
  const next = sessionsTaskChain.then(op);
  sessionsTaskChain = next.catch(() => {});
  return next;
};

async function unregisterBackgroundFetchAsyncSessionsNow(): Promise<boolean> {
  if (!BackgroundTaskModule) return false;
  try {
    await BackgroundTaskModule!.unregisterTaskAsync(
      BACKGROUND_FETCH_TASK_SESSIONS,
    );
    storage.remove(SESSIONS_TASK_INTERVAL_KEY);
    console.log("Successfully unregistered background fetch sessions task");
    return true;
  } catch (error) {
    console.warn("Failed to unregister background fetch sessions task:", error);
    writeErrorLog("Error unregistering background fetch sessions task", error);
    return false;
  }
}

async function registerBackgroundFetchAsyncSessionsNow(): Promise<boolean> {
  if (!BackgroundTaskModule) {
    console.log(
      "BackgroundTask module not available (TV platform or not supported)",
    );
    return false;
  }

  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(
      BACKGROUND_FETCH_TASK_SESSIONS,
    );
    // Registering restarts the schedule on Android, so a task at this interval
    // is left alone. One registered with seconds (read as minutes) is redone.
    if (
      isRegistered &&
      storage.getNumber(SESSIONS_TASK_INTERVAL_KEY) ===
        SESSIONS_TASK_INTERVAL_MINUTES
    ) {
      console.log("Background fetch sessions task already registered");
      return true;
    }

    await BackgroundTaskModule!.unregisterTaskAsync(
      BACKGROUND_FETCH_TASK_SESSIONS,
    );
    await BackgroundTaskModule!.registerTaskAsync(
      BACKGROUND_FETCH_TASK_SESSIONS,
      { minimumInterval: SESSIONS_TASK_INTERVAL_MINUTES },
    );
    storage.set(SESSIONS_TASK_INTERVAL_KEY, SESSIONS_TASK_INTERVAL_MINUTES);
    console.log("Successfully registered background fetch sessions task");
    return true;
  } catch (error) {
    console.warn("Failed to register background fetch sessions task:", error);
    writeErrorLog("Error registering background fetch sessions task", error);
    return false;
  }
}

export const registerBackgroundFetchAsyncSessions = () =>
  enqueueSessionsTask(registerBackgroundFetchAsyncSessionsNow);
export const unregisterBackgroundFetchAsyncSessions = () =>
  enqueueSessionsTask(unregisterBackgroundFetchAsyncSessionsNow);
