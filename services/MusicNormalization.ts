import { Platform } from "react-native";
import type { Track } from "react-native-track-player";
import {
  DEFAULT_MUSIC_NORMALIZATION_MODE,
  type MusicNormalizationMode,
} from "@/constants/Music";
import {
  getNormalizationVolume,
  type TrackNormalizationGains,
} from "@/features/music/normalization";

const TrackPlayer = Platform.isTV
  ? null
  : require("react-native-track-player").default;

// Module state, not React state: the playback service driving this outlives
// the React tree.
let mode: MusicNormalizationMode = DEFAULT_MUSIC_NORMALIZATION_MODE;
let activeGains: TrackNormalizationGains | undefined;

// The player volume belongs to normalization alone; the user's volume is the
// system one, applied after this.
const setPlayerVolume = () => {
  if (!TrackPlayer || !activeGains) return;
  TrackPlayer.setVolume(getNormalizationVolume(activeGains, mode)).catch(() => {
    // The player was torn down; the next track sets it again.
  });
};

export const setMusicNormalizationMode = (next: MusicNormalizationMode) => {
  mode = next;
  setPlayerVolume();
};

/** Call when a track becomes active, or just before it is handed over. */
export const setMusicNormalizationTrack = (track: Track) => {
  activeGains = {
    normalizationGain: track.normalizationGain,
    albumNormalizationGain: track.albumNormalizationGain,
  };
  if (mode !== "off") setPlayerVolume();
};

/** For when the native player may have lost the volume. */
export const applyMusicNormalization = () => {
  if (mode !== "off") setPlayerVolume();
};
