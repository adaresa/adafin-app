// First, so the startup trace (constants/PerfTrace.ts) times the cold start from here.
import "./utils/perf/startup";
import { Platform } from "react-native";
import "expo-router/entry";

if (!Platform.isTV) {
  const TrackPlayer = require("react-native-track-player").default;
  TrackPlayer.registerPlaybackService(
    () => require("./services/PlaybackService").PlaybackService,
  );
}
