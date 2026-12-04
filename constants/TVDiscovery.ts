/**
 * The lookup only keeps a container out of the player and must not hold up a
 * launch: the SDK's axios has no timeout, so an unreachable server would leave
 * the screen black.
 */
export const TOP_SHELF_PLAY_LOOKUP_TIMEOUT = 3000;

/** 2:3, as Apple TV draws it. */
export const TV_DISCOVERY_POSTER_WIDTH = 400;
export const TV_DISCOVERY_POSTER_HEIGHT = 600;

export const TV_DISCOVERY_LANDSCAPE_HEIGHT = 1080;
