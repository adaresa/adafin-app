/** Neither axios nor the platforms give up on a server that never answers. */
export const STREAMYSTATS_REQUEST_TIMEOUT_MS = 15_000;

/**
 * Only for a refresh while lists show: each attempt at a silent server costs a
 * whole timeout, and the failed first load offers Retry.
 */
export const STREAMYSTATS_REFRESH_RETRIES = 3;
