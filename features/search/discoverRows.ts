import { MediaType } from "@/features/seerr/types";
import { Endpoints } from "@/features/seerr/useSeerr";
import type { GenreMedia } from "./genres";

export type DiscoverRowKey =
  | "trending"
  | "popular_movies"
  | "popular_tv"
  | "upcoming_movies"
  | "upcoming_tv";

/** Seerr's dates are days: YYYY-MM-DD. */
export const today = () => new Date().toISOString().split("T")[0];

/** Seerr's own Discover rows, asked as its web app asks them. */
export const DISCOVER_ROWS: {
  key: DiscoverRowKey;
  /** What the row holds, for the scope chips; trending mixes both. */
  media?: GenreMedia;
  endpoint: string;
  params?: (day: string) => Record<string, string>;
}[] = [
  { key: "trending", endpoint: Endpoints.DISCOVER_TRENDING },
  {
    key: "popular_movies",
    media: MediaType.MOVIE,
    endpoint: Endpoints.DISCOVER_MOVIES,
  },
  { key: "popular_tv", media: MediaType.TV, endpoint: Endpoints.DISCOVER_TV },
  {
    key: "upcoming_movies",
    media: MediaType.MOVIE,
    endpoint: Endpoints.DISCOVER_MOVIES,
    params: (day) => ({ primaryReleaseDateGte: day }),
  },
  {
    key: "upcoming_tv",
    media: MediaType.TV,
    endpoint: Endpoints.DISCOVER_TV,
    params: (day) => ({ firstAirDateGte: day }),
  },
];
