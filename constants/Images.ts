/** Phone detail pages: the parallax header reserves a slot this tall. */
export const LOGO_HEIGHT = 130;

/**
 * Longest side of an image sized to the box it covers: a backdrop on a tall 3x
 * header would pass 2600 px; 1920 keeps it near sharp at about 8 MB decoded.
 */
export const MAX_IMAGE_SIDE_PX = 1920;

/** Logos are wide, so a taller one buys a bitmap no screen draws that large. */
export const MAX_LOGO_HEIGHT_PX = 600;

/**
 * Each side rounds up to a step, so a card drawn at slightly different widths
 * (grid column, row, window size) is downloaded once.
 */
export const IMAGE_SIZE_STEP_PX = 100;

/**
 * Today's widest card is under 600 px; the cap is for the window nobody
 * planned for, where a poster this wide already decodes to almost 4 MB.
 */
export const MAX_CARD_IMAGE_WIDTH_PX = 800;

/** jellyfin-apiclient's `normalizeImageOptions` values: 80 for a Backdrop, 90 for the rest. */
export const BACKDROP_IMAGE_QUALITY = 80;
export const IMAGE_QUALITY = 90;

/**
 * Posters share the disk cache with every manhwa page read online, and iOS cuts
 * a full cache to half, least recently used first: too small, and a long read
 * takes Home's artwork with it. A TV reads no manhwa and has less storage.
 */
export const IMAGE_DISK_CACHE_BYTES = 600 * 1024 * 1024;
export const TV_IMAGE_DISK_CACHE_BYTES = 200 * 1024 * 1024;
