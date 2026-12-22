import { Platform } from "react-native";
import {
  FLOATING_BAR_BOTTOM_GAP,
  FLOATING_BAR_HEIGHT,
} from "@/features/shell/floatingTabBarLayout";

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

/** An album's cover on a shelf: wider than a poster, since it is square. */
export const MUSIC_COVER_WIDTH = 144;
/** The narrowest cover in the albums grid: two columns on a phone. */
export const MUSIC_GRID_MIN_CELL = 148;
/** A track's cover in a row. */
export const MUSIC_TRACK_ARTWORK = 46;
/** An artist's or playlist's picture in a list. */
export const MUSIC_ROW_ARTWORK = 56;
/** The cover at the top of an album or playlist, as a share of the window's short side. */
export const MUSIC_DETAIL_COVER_RATIO = 0.56;
/** A downloaded album's cover, in pixels: sharp at the top of its page. */
export const MUSIC_KEPT_COVER = 800;
/** Tracks a section shows before "Show all". */
export const MUSIC_SECTION_TRACKS = 5;
/** Covers a playlist without a picture of its own is drawn from. */
export const MUSIC_MOSAIC_TILES = 4;

export const MINI_PLAYER_HEIGHT = 58;
/** Between the mini player and the tab bar under it. */
export const MINI_PLAYER_GAP = 8;
/** The tab bar's top over the window's bottom inset: iOS's own, and the one Android draws. */
export const MINI_PLAYER_TAB_BAR_TOP =
  Platform.OS === "android"
    ? FLOATING_BAR_BOTTOM_GAP + FLOATING_BAR_HEIGHT
    : 50;

/** Seconds a screen reader's swipe moves the song. */
export const MUSIC_SEEK_STEP = 10;

/** The mini player's cover. Now playing asks for the same one, to have a picture from its first frame. */
export const MINI_PLAYER_ARTWORK_SIZE = 42;
