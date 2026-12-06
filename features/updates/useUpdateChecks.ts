import * as Updates from "expo-updates";
import { useEffect } from "react";
import { AppState } from "react-native";
import { checkForUpdate, updatesActive } from "./otaUpdates";

/**
 * Checks for an update once the app has started and each time it comes back
 * to the foreground. Mounted once, at the root; it never blocks start-up.
 */
export const useUpdateChecks = () => {
  useEffect(() => {
    if (!updatesActive()) return;
    checkForUpdate(true);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") checkForUpdate();
    });
    return () => subscription.remove();
  }, []);
};

/** Whether a downloaded update waits for the next start. */
export const useUpdateReady = (): boolean => {
  const { isUpdatePending } = Updates.useUpdates();
  return isUpdatePending && updatesActive();
};
