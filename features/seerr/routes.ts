// The routes the capture calls, keyed as the spec templates them. Reads only:
// a write would leave data on the server, and `POST /request` answers the
// shape of `GET /request/{requestId}` anyway.
export interface AppRoute {
  template: string;
  params?: Record<string, string | number>;
  query?: Record<string, string | number>;
  // Anything else stops the capture, or a 401 would silently write a
  // shapeless fixture the contract test skips.
  expect?: number;
  note?: string;
}

// TMDB ids that will not disappear.
const DUNE = 693134;
const GAME_OF_THRONES = 1399;
const BRAD_PITT = 287;

export const SIGNED_IN_USER = "{signed-in user}";

export const APP_ROUTES: AppRoute[] = [
  { template: "GET /status" },
  { template: "GET /auth/me" },
  { template: "GET /settings/discover" },

  { template: "GET /discover/trending" },
  { template: "GET /discover/movies" },
  { template: "GET /discover/tv" },
  { template: "GET /discover/genreslider/movie" },
  { template: "GET /discover/genreslider/tv" },
  {
    template: "GET /discover/movies/studio/{studioId}",
    params: { studioId: 2 },
    note: "Walt Disney Pictures, one of the studios the discover row offers.",
  },
  {
    template: "GET /discover/tv/network/{networkId}",
    params: { networkId: 213 },
    note: "Netflix, one of the networks the discover row offers.",
  },

  {
    template: "GET /search",
    query: { query: "pitt" },
    note: "Answers with all three result shapes, so the fixture covers the union rather than only films.",
  },

  { template: "GET /request", query: { take: 3 } },
  { template: "GET /request/count" },
  {
    template: "GET /media",
    query: { filter: "allavailable", take: 3, sort: "mediaAdded" },
    note: "Discover's recently added row, as Seerr's RecentlyAddedSlider asks for it.",
  },

  { template: "GET /movie/{movieId}", params: { movieId: DUNE } },
  {
    template: "GET /movie/{movieId}/ratings",
    params: { movieId: DUNE },
    expect: 404,
    note: "Rotten Tomatoes has no entry for this one, and the app treats that as normal rather than as a failure.",
  },

  { template: "GET /tv/{tvId}", params: { tvId: GAME_OF_THRONES } },
  { template: "GET /tv/{tvId}/ratings", params: { tvId: GAME_OF_THRONES } },
  {
    template: "GET /tv/{tvId}/season/{seasonNumber}",
    params: { tvId: GAME_OF_THRONES, seasonNumber: 1 },
  },

  { template: "GET /person/{personId}", params: { personId: BRAD_PITT } },
  {
    template: "GET /person/{personId}/combined_credits",
    params: { personId: BRAD_PITT },
  },

  { template: "GET /user", query: { take: 3 } },

  {
    template: "GET /service/radarr",
    note: "Answers an empty list when nothing is configured, which is still a shape.",
  },
  { template: "GET /service/sonarr" },

  {
    template: "GET /settings/public",
    note: "Whether the server shows the specials and takes partial series requests.",
  },
  {
    template: "GET /user/{userId}/quota",
    params: { userId: SIGNED_IN_USER },
    note: "Another user's quota takes Manage Users and Manage Requests, so it is the capture's own.",
  },
];
