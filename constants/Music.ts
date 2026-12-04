/** `album` falls back to `track` without an album gain; `track` to untouched. */
export const MUSIC_NORMALIZATION_MODES = ["off", "track", "album"] as const;
export type MusicNormalizationMode = (typeof MUSIC_NORMALIZATION_MODES)[number];

/**
 * Off, so an update does not make everyone's music quieter: the server levels
 * to -18 LUFS and most masters are louder.
 */
export const DEFAULT_MUSIC_NORMALIZATION_MODE: MusicNormalizationMode = "off";

/** The player volume cannot amplify, and above 1 a full scale master clips. */
export const MUSIC_NORMALIZATION_MAX_VOLUME = 1;

/** User downloads and the look-ahead cache. */
export const AUDIO_STORAGE_INDEX_KEY = "audio_storage.v1.json";

export const MUSIC_LOOKAHEAD_COUNTS = [1, 2, 3, 5] as const;
