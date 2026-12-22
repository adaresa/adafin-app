import { useEffect } from "react";
import { Platform } from "react-native";
import {
  CastState,
  startCastDiscovery,
  useCastState,
} from "@/modules/mpv-player/src/cast";
import { writeErrorLog } from "@/utils/log";

/** Looks for Chromecasts, and says whether there is one to offer a Cast button for. */
export const useCastOffered = (): boolean => {
  const state = useCastState();

  useEffect(() => {
    if (Platform.isTV) return;
    startCastDiscovery().catch((error) => {
      writeErrorLog("Chromecast discovery failed to start", error);
    });
  }, []);

  return (
    !Platform.isTV && state !== null && state !== CastState.NO_DEVICES_AVAILABLE
  );
};
