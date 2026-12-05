import { AppState, type NativeEventSubscription } from "react-native";

/**
 * Runs `run` each time the app comes to the foreground; returns the unsubscribe.
 * The listener can outlive an account switch, so `run` must read the api when it runs.
 */
export const onAppForeground = (run: () => void): (() => void) => {
  const subscription: NativeEventSubscription = AppState.addEventListener(
    "change",
    (state) => {
      if (state === "active") run();
    },
  );

  return () => subscription.remove();
};
