import {
  SEERR_IMAGE_QUALITY,
  SEERR_STILL_SIZE,
  SEERR_STILL_WIDTH,
} from "@/constants/Seerr";

const TMDB_IMAGES = "https://image.tmdb.org/";
const TMDB_IMAGE_URL = /^https:\/\/image\.tmdb\.org\/t\/p\/[^/]+\/(.+)$/i;
// The other host Seerr's resizer takes.
const THETVDB_IMAGE_URL = /^https:\/\/artworks\.thetvdb\.com\//i;
const FULL_URL = /^https?:\/\//i;

export const resizedImageUrl = (
  baseUrl: string,
  url: string,
  width: number,
  quality = SEERR_IMAGE_QUALITY,
): string =>
  `${baseUrl}/_next/image?${new URLSearchParams({
    url,
    w: `${width}`,
    q: `${quality}`,
  }).toString()}`;

// As Seerr's CachedImage: through the server's image cache when it is on.
export const tmdbImageUrl = (
  baseUrl: string,
  path: string | null | undefined,
  size: string,
  cacheImages: boolean,
): string | undefined => {
  if (!path) return undefined;
  const image = `t/p/${size}/${path.replace(/^\/+/, "")}`;
  return cacheImages
    ? `${baseUrl}/imageproxy/tmdb/${image}`
    : `${TMDB_IMAGES}${image}`;
};

// Seerr sends a TMDB path, a full-size TMDB URL, or TheTVDB artwork, which
// has no smaller size and goes through Seerr's resizer.
export const episodeStillUrl = (
  baseUrl: string,
  still: string | null | undefined,
  cacheImages: boolean,
): string | undefined => {
  if (!still) return undefined;
  const tmdb = TMDB_IMAGE_URL.exec(still);
  if (tmdb) {
    return tmdbImageUrl(baseUrl, tmdb[1], SEERR_STILL_SIZE, cacheImages);
  }
  if (THETVDB_IMAGE_URL.test(still)) {
    return resizedImageUrl(baseUrl, still, SEERR_STILL_WIDTH);
  }
  if (FULL_URL.test(still)) return still;
  return tmdbImageUrl(baseUrl, still, SEERR_STILL_SIZE, cacheImages);
};
