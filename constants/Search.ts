import type { PersonKind } from "@jellyfin/sdk/lib/generated-client/models";

/** How many results each section of the library search shows. */
export const SEARCH_RESULT_LIMIT = 10;

/** How long typing must pause before the TV search page searches. */
export const TV_SEARCH_DEBOUNCE_MS = 200;

/**
 * How many people a search asks for before keeping the best matches. The
 * Persons API answers in name order at best, not by relevance, so the first
 * few of a short search are rarely the ones meant. Jellyfin Web asks for as
 * many.
 */
export const SEARCH_PEOPLE_FETCH_LIMIT = 100;

/**
 * How many people a search asks for once more when its first answer came back
 * full. A full answer was cut off somewhere along the alphabet, and the best
 * match can lie past the cut: on a large library "Tom Hanks" sorts after a
 * hundred names that merely contain "tom". Ten times the first ask covers
 * that without making every search carry it.
 */
export const SEARCH_PEOPLE_WIDE_FETCH_LIMIT = 1000;

/**
 * Person types the People section leaves out, as Jellyfin Web does. A music
 * library registers every artist as a person, so without this a search for an
 * actor lists musicians too; those already have the Artists section.
 */
export const SEARCH_EXCLUDED_PERSON_TYPES: PersonKind[] = [
  "Artist",
  "AlbumArtist",
];

/**
 * How many of a studio's titles one page asks for. The TV mounts every poster
 * of its grid at once and shows more of them per screen, so it asks for more.
 */
export const STUDIO_PAGE_SIZE = 18;
export const STUDIO_TV_PAGE_SIZE = 36;

/**
 * Search & Add: one field, results from the library (Watch) and the bridge
 * (Read), Seerr's Discover and requests.
 */
/** How long typing must pause before a search goes out. */
export const SEARCH_DEBOUNCE_MS = 250;
/** Results asked of Jellyfin per kind (movies, shows, episodes). */
export const SEARCH_WATCH_LIMIT = 24;
/** Collections, people and music asked of Jellyfin together. */
export const SEARCH_MORE_LIMIT = 12;
/** Rows a section shows before "Show all". */
export const SEARCH_SECTION_SHOWN = 6;
/** "Not in your library" rows from Seerr. */
export const SEARCH_ADD_LIMIT = 8;
/** How long a search's answers count as fresh. */
export const SEARCH_STALE_MS = 60_000;
/** Recent searches kept on this device, newest first. */
export const SEARCH_RECENT_LIMIT = 8;
export const SEARCH_RECENT_STORAGE_KEY = "adafin.search.recent.v1";
/** Posters per Discover row (Seerr's first page holds 20). */
export const DISCOVER_ROW_LIMIT = 20;
/** How long Discover's rows count as fresh. */
export const DISCOVER_STALE_MS = 10 * 60_000;
/** Requests on Your requests' first page, and in Search's preview of it. */
export const MY_REQUESTS_PAGE_SIZE = 20;
export const MY_REQUESTS_PREVIEW = 3;
