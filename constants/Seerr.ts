import { Platform } from "react-native";

/** w-28 on the phone Seerr detail page. */
export const SEERR_DETAIL_POSTER_WIDTH = 112;

export const SEERR_USER_STORAGE_KEY = "SEERR_USER";
export const SEERR_COOKIES_STORAGE_KEY = "SEERR_COOKIES";
/** SecureStore, per server and user: the password auto-login keeps. */
export const SEERR_PASSWORD_KEY_PREFIX = "seerrpw_";

/** 20 results a page. */
export const SEERR_SEARCH_PAGES = 4;

/** Next.js's own default. */
export const SEERR_IMAGE_QUALITY = 75;

/** Images follow its cacheImages, the request sheets its specials and partial requests. */
export const SEERR_PUBLIC_SETTINGS_STALE_MS = 10 * 60 * 1000;

/**
 * A phone draws the backdrop at most 1206 px wide; TMDB's face-aware crops stay
 * small through Seerr's image cache, where its plain sizes grow. A TV draws it
 * full screen.
 */
export const SEERR_BACKDROP_SIZE = Platform.isTV
  ? "w1920_and_h800_multi_faces"
  : "w1000_and_h450_multi_faces";

/** Drawn under a fade 320 pt wide on a phone and 640 on a TV. */
export const SEERR_CARD_BACKDROP_SIZE = "w710_and_h400_multi_faces";

/** Drawn 128 pt wide; the width is what Seerr's resizer brings TheTVDB art to. */
export const SEERR_STILL_SIZE = "w300";
export const SEERR_STILL_WIDTH = 640;

export const SEERR_SEASON_HEADER_HEIGHT = 48;

/** An episode passing under a pinned header fades out rather than leave a strip. */
export const SEERR_SEASON_FADE_HEIGHT = 32;

/** How far a pinned header follows the scroll before the band above is opaque. */
export const SEERR_SEASON_BAND_FADE = 24;

/** Only while one of its downloads is under way, as Seerr's refreshIntervalHelper. */
export const SEERR_DOWNLOAD_REFRESH_MS = 15_000;

/**
 * A TV Discover row at 1080p, scaled with scaleSize: unscaled, Android TV (laid
 * out on 960 by 540) drew them twice as large as Apple TV.
 */
export const SEERR_TV_ROW_PADDING = 32;
export const SEERR_TV_ROW_CARD_GAP = 40;
export const SEERR_TV_ROW_TITLE_GAP = 8;
export const SEERR_TV_ROW_GAP = 8;

/** At 1080p; the seasons count is how many it lists before a "+N". */
export const SEERR_TV_REQUEST_CARD_WIDTH = 640;
export const SEERR_TV_REQUEST_CARD_POSTER = {
  width: 120,
  height: 180,
} as const;
export const SEERR_TV_REQUEST_CARD_SEASONS = 5;

export const SEERR_TV_SLIDE_CARD_WIDTH = 300;

export const SEERR_TV_SECTION_GAP = 48;
export const SEERR_TV_SEASON_CARD_WIDTH = 240;

/** Every poster in the TV grid is mounted at once, so roles come in steps. */
export const SEERR_TV_PERSON_ROLES_STEP = 40;

export const SEERR_TV_PERSON_PHOTO = 200;
export const SEERR_TV_BIOGRAPHY_LINES = 4;

export const SEERR_TV_BADGE_SIZE = 36;
export const SEERR_TV_BADGE_INSET = 10;

/** A season row the quota leaves no room for, greyed as on Seerr's site. */
export const SEERR_BLOCKED_OPACITY = 0.45;

/** About 18%, behind a season's status icon. */
export const SEERR_STATUS_TINT_ALPHA = "2e";

// Jellyseerr-era names: each is read once, moved to the name above and deleted.
export const LEGACY_SEERR_USER_STORAGE_KEY = "JELLYSEERR_USER";
export const LEGACY_SEERR_COOKIES_STORAGE_KEY = "JELLYSEERR_COOKIES";
export const LEGACY_SEERR_PASSWORD_KEY_PREFIX = "jellyseerrpw_";
/** Custom headers' name, in MMKV and SecureStore. */
export const LEGACY_SEERR_HEADERS_NAME = "jellyseerr";
