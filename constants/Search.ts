import type { PersonKind } from "@jellyfin/sdk/lib/generated-client/models";
import { Platform } from "react-native";

/** Per section of the library search. */
export const SEARCH_RESULT_LIMIT = 10;

export const TV_SEARCH_DEBOUNCE_MS = 200;

/**
 * The Persons API answers in name order, not by relevance, so a search asks
 * for many and keeps the best. Jellyfin Web asks for as many.
 */
export const SEARCH_PEOPLE_FETCH_LIMIT = 100;

/**
 * Asked once more when the first answer came back full: the best match can lie
 * past the alphabetical cut ("Tom Hanks" after a hundred names holding "tom").
 */
export const SEARCH_PEOPLE_WIDE_FETCH_LIMIT = 1000;

/**
 * As Jellyfin Web: a music library registers every artist as a person, and
 * they already have the Artists section.
 */
export const SEARCH_EXCLUDED_PERSON_TYPES: PersonKind[] = [
  "Artist",
  "AlbumArtist",
];

/** The TV mounts every poster of its grid at once and shows more per screen. */
export const STUDIO_PAGE_SIZE = 18;
export const STUDIO_TV_PAGE_SIZE = 36;

// Search & Add: the library (Watch), the bridge (Read), Seerr's Discover and requests.
export const SEARCH_DEBOUNCE_MS = 250;
/** Per kind: movies, shows, episodes. */
export const SEARCH_WATCH_LIMIT = 24;
/** Collections, people and music together. */
export const SEARCH_MORE_LIMIT = 12;
/** Rows before "Show all". */
export const SEARCH_SECTION_SHOWN = 6;
/** "Not in your library" titles from Seerr: rows on a phone, posters in a browser. */
export const SEARCH_ADD_LIMIT = Platform.OS === "web" ? 20 : 8;
/** The TV's row of the same titles runs along the page. */
export const TV_SEARCH_ADD_LIMIT = 20;
export const SEARCH_STALE_MS = 60_000;
export const SEARCH_RECENT_LIMIT = 8;
export const SEARCH_RECENT_STORAGE_KEY = "adafin.search.recent.v1";
/** Seerr's first page holds 20. */
export const DISCOVER_ROW_LIMIT = 20;
export const DISCOVER_STALE_MS = 10 * 60_000;
/** Genres hardly change; their backdrops are Seerr's pick of the moment. */
export const GENRES_STALE_MS = 24 * 60 * 60_000;
/** A genre tile: wide, so two and a bit fit on a phone. */
export const GENRE_TILE_WIDTH = 168;
export const GENRE_TILE_HEIGHT = 92;
export const MY_REQUESTS_PAGE_SIZE = 20;
export const MY_REQUESTS_PREVIEW = 3;
/** Seerr looks at its download queues once a minute: twice as often never lags far. */
export const REQUESTS_DOWNLOADING_REFRESH_MS = 30_000;
/** An approved request starts to download within the day, or not soon. */
export const REQUESTS_WAITING_MAX_AGE_MS = 24 * 60 * 60_000;
export const REQUESTS_WAITING_REFRESH_MS = 60_000;
