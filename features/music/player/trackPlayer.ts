import { Platform } from "react-native";

// Not on TV: the native module does not exist there.
const TrackPlayerModule = Platform.isTV
  ? null
  : require("react-native-track-player");

export const TrackPlayer = TrackPlayerModule?.default ?? null;
export const Capability = TrackPlayerModule?.Capability;
export const TPRepeatMode = TrackPlayerModule?.RepeatMode;
export type Track = NonNullable<typeof TrackPlayerModule>["Track"];
export type Progress = NonNullable<typeof TrackPlayerModule>["Progress"];
