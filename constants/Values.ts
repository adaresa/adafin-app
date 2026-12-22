import type { ImageTransition } from "expo-image";
import { Platform } from "react-native";

export const TAB_HEIGHT = Platform.OS === "android" ? 58 : 74;

// Share of the window height. Keeping the page visible behind a long list tells
// the user the sheet is a layer, not a new screen.
export const SHEET_MAX_HEIGHT_RATIO = 0.85;

// On top of the safe area insets.
export const SHEET_PADDING = 16;
export const SHEET_PADDING_TOP = 8;
export const SHEET_RADIUS = 28;
export const SHEET_HANDLE_WIDTH = 36;
/** On a wider window the global sheet stops here and sits in the middle. */
export const SHEET_MAX_WIDTH = 640;

// So the check mark of a single-choice filter is seen before its sheet closes.
export const FILTER_SINGLE_CHOICE_CLOSE_DELAY_MS = 250;

/** Android's own line between a phone and a tablet, in dp. */
export const TABLET_MIN_SHORT_SIDE = 600;

/** As TMDB's artwork is cut. */
export const POSTER_ASPECT_RATIO = 10 / 15;

export const MEDIA_OPTIONS_BUTTON_SIZE = 48;
export const MEDIA_OPTIONS_BUTTON_FILL_OPACITY = 0.7;

/**
 * Collection type and server of each hidden singleton view (Live TV,
 * Collections, Playlists), which carries it over when Jellyfin 12 changes its id.
 */
export const HIDDEN_LIBRARY_ORIGINS_STORAGE_KEY = "hiddenLibraryOrigins";

const POSTER_IMAGE_TRANSITION_DURATION = 150;
const BACKGROUND_IMAGE_TRANSITION_DURATION = 300;

// Only images from the network fade, so a card scrolled back into view does
// not fade in again.
export const POSTER_IMAGE_TRANSITION: ImageTransition = {
  duration: POSTER_IMAGE_TRANSITION_DURATION,
  skipOnCacheHit: "all",
};

export const BACKGROUND_IMAGE_TRANSITION: ImageTransition = {
  duration: BACKGROUND_IMAGE_TRANSITION_DURATION,
  skipOnCacheHit: "all",
};

/** A few frames for the cover to be drawn: Android turns a picture of what is on screen. */
export const ORIENTATION_COVER_DRAW_MS = 50;

/** How long an upright page has to finish turning and lay itself out before its cover lifts. */
export const ORIENTATION_COVER_SETTLE_MS = 300;

/** The longest a page that never turns upright stays covered. */
export const ORIENTATION_COVER_LIMIT_MS = 3000;
