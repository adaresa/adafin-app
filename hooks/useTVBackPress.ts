import { type DependencyList, useEffect } from "react";
import { BackHandler, Platform } from "react-native";

type TVBackPressHandler = () => boolean | undefined;

let TVEventControl: {
  enableTVMenuKey: () => void;
  disableTVMenuKey: () => void;
} | null = null;

if (Platform.isTV) {
  try {
    TVEventControl = require("react-native").TVEventControl;
  } catch {
    TVEventControl = null;
  }
}

export function enableTVMenuKeyInterception() {
  if (Platform.isTV && TVEventControl) {
    TVEventControl.enableTVMenuKey();
  }
}

export function disableTVMenuKeyInterception() {
  if (Platform.isTV && TVEventControl) {
    TVEventControl.disableTVMenuKey();
  }
}

export function useTVMenuKeyInterception(enabled = true) {
  useEffect(() => {
    if (!Platform.isTV) return;

    if (enabled) {
      enableTVMenuKeyInterception();
      return;
    }

    disableTVMenuKeyInterception();
  }, [enabled]);
}

/** TV back presses: Android TV's back button, and tvOS menu while interception is on. */
export function useTVBackPress(
  handler: TVBackPressHandler,
  deps: DependencyList,
) {
  useEffect(() => {
    if (!Platform.isTV) return;

    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      handler,
    );

    return () => {
      subscription.remove();
    };
  }, deps);
}
