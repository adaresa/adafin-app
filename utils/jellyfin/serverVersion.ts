/** Jellyfin's non-ISO sentinel for server-side original-track selection. */
export const ORIGINAL_LANGUAGE = "OriginalLanguage";

const isServerMajorAtLeast = (
  version: string | null | undefined,
  min: number,
) => {
  const major = version?.split(".", 1)[0];
  return /^\d+$/.test(major ?? "") && Number(major) >= min;
};

/** Landed in Jellyfin 12, see jellyfin/jellyfin#12579. */
export const supportsOriginalAudioLanguage = (version?: string | null) =>
  isServerMajorAtLeast(version, 12);

/** `GET /Items/{itemId}/Collections`, jellyfin/jellyfin#15516; older servers 404. */
export const supportsItemCollections = (version?: string | null) =>
  isServerMajorAtLeast(version, 12);

/** Quick Connect's authorize takes a `userId` since 10.9; 10.8 approves for the caller. */
export const supportsQuickConnectForOtherUsers = (version?: string | null) => {
  const [major, minor] = (version ?? "").split(".", 2);
  if (!/^\d+$/.test(major ?? "") || !/^\d+$/.test(minor ?? "")) return false;
  return Number(major) > 10 || (Number(major) === 10 && Number(minor) >= 9);
};

/**
 * Jellyfin 12 scopes BoxSet and Playlist queries to their parent library
 * (jellyfin/jellyfin#16882, #16893); older servers drop the parent.
 */
export const supportsLibraryCollectionsAndPlaylists = (
  version?: string | null,
) => isServerMajorAtLeast(version, 12);

/** Language filters, jellyfin/jellyfin#9787; older servers ignore them. */
export const supportsLanguageFilters = (version?: string | null) =>
  isServerMajorAtLeast(version, 12);

/** `/Persons` ignores `excludePersonTypes` before Jellyfin 12. */
export const honoursExcludedPersonTypes = (version?: string | null) =>
  isServerMajorAtLeast(version, 12);

/**
 * Whether the name bounds cut at a sort name, as a letter jump needs. 10.11.0
 * to 10.11.2 compare the first character of the display name too
 * (jellyfin/jellyfin#15282). An unknown version is not jumped on.
 */
export const supportsNameBounds = (version?: string | null) => {
  const [major, minor, patch] = (version ?? "").split(".", 3);
  if (!/^\d+$/.test(major ?? "") || !/^\d+$/.test(minor ?? "")) return false;
  if (Number(major) !== 10 || Number(minor) !== 11) return true;
  return Number.parseInt(patch ?? "", 10) >= 3;
};

/**
 * Whether `SeriesDatePlayed` sorts quickly: 10.11 runs a subquery per series
 * row (jellyfin/jellyfin#15587, 67 s for a page) or does not map it; 10.10
 * and 12 are fine. An unknown version gets the plain key.
 */
export const sortsSeriesDatePlayedQuickly = (version?: string | null) => {
  const [major, minor] = (version ?? "").split(".", 2);
  if (!/^\d+$/.test(major ?? "") || !/^\d+$/.test(minor ?? "")) return false;
  return Number(major) >= 12 || (Number(major) === 10 && Number(minor) <= 10);
};

/** Per-version UserData from Jellyfin 12 (jellyfin/jellyfin#16828). */
export const supportsPerVersionUserData = (version?: string | null) =>
  isServerMajorAtLeast(version, 12);
