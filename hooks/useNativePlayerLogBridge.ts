import { useEffect } from "react";
import { Platform } from "react-native";
import MpvPlayerModule from "@/modules/mpv-player";
import { type LogLevel, writeToLog } from "@/utils/log";

const levelForNativeType = (type: string): LogLevel => {
  switch (type) {
    case "Error":
      return "ERROR";
    case "Warn":
      return "WARN";
    default:
      return "INFO";
  }
};

/**
 * Mirrors the native player's log (mpv, audio output, AVAudioSession route)
 * into the app log, Settings → Logs and logs.txt. iOS and tvOS only.
 */
export function useNativePlayerLogBridge() {
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    const subscription = MpvPlayerModule.addListener(
      "onNativeLog",
      ({ message, type }) => {
        writeToLog(levelForNativeType(type), `[native player] ${message}`);
      },
    );
    return () => subscription.remove();
  }, []);
}
