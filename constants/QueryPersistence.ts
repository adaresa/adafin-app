/**
 * Query key families written to disk. Every launch parses them, so a family
 * belongs only if launch or an offline screen reads it. Downloaded video
 * answers from the downloads database instead.
 */
export const PERSISTED_QUERY_FAMILIES: readonly string[] = [
  "home",
  "suggestedMovies",
  // The Favorites tab's see-all grids; its rows come from `home`.
  "favorites",
  // Home's line for what was asked for and comes out soon.
  "coming-up",
  // Home's Streamystats rows wait for the server info.
  "jellyfin",
  "streamystats",
  // Audio & Subtitles settings: language preferences and choices.
  "authUser",
  "cultures",
  "user-views",
  "library",
  "library-data",
  // The cache is the only offline source for browsing music.
  "music-latest",
  "music-recently-played",
  "music-frequently-played",
  "music-artists",
  "music-albums",
  "music-playlists",
  "music-artist",
  "music-artist-albums",
  "music-artist-top-tracks",
  "music-album",
  "music-album-tracks",
  "music-playlist",
  "music-playlist-tracks",
  // The badge telling which playlists play offline.
  "playlist-tracks-status",
];

/** A library scrolled to its end must not become a blob every launch parses. */
export const MAX_PERSISTED_PAGES = 3;

/** Offline music browsing would lose whatever lies past the cut. */
export const UNTRIMMED_INFINITE_FAMILIES: readonly string[] = [
  "music-albums",
  "music-artists",
  "music-playlists",
];
