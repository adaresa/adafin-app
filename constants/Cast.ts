/**
 * The official receiver's session client name. The server keys a session on
 * client + device + user, so a stop reported for the receiver uses this name.
 */
export const JELLYFIN_RECEIVER_CLIENT = "Chromecast";

/**
 * Auto's ceiling on a Chromecast stick (its Cast SDK model name). Above it the
 * server copies films into keyframe-cut HLS segments of up to 25 MB, and the
 * stick, which keeps about 30 MB of video, freezes on any of 16 MB or more.
 * A quality picked by hand passes it.
 */
export const CHROMECAST_STICK_MODEL = "Chromecast";
export const CHROMECAST_STICK_AUTO_MAX_BITRATE = 7_000_000;

/**
 * For a TV whose Cast name the receiver cannot take, plus this many trailing
 * characters of its Cast device id, so two such TVs don't share a DeviceId.
 */
export const RECEIVER_FALLBACK_NAME = "Chromecast";
export const RECEIVER_FALLBACK_ID_LENGTH = 8;

/**
 * Sent when the user picked no cap. The receiver keeps the last cap it got for
 * as long as its app runs, so every message states one.
 */
export const RECEIVER_UNCAPPED_BITRATE = 120_000_000;

/** A Cast message is capped at 64 KB, so a long queue goes as a window. */
export const RECEIVER_MAX_QUEUE_ITEMS = 100;

/**
 * A receiver that cannot reach the server fails without a word back, so this
 * wait is the only sign of it. Loading takes a few seconds on a home network.
 */
export const RECEIVER_LOAD_TIMEOUT_MS = 30_000;

/** A session that changes on every try is a device the sender cannot hold. */
export const RECEIVER_CHANNEL_OPEN_ATTEMPTS = 3;

/**
 * jellyfin-web's dashboard session window. The server stops a playing session
 * silent for 5 minutes, so one still playing was active well within it.
 */
export const RECEIVER_SESSION_WINDOW_SECONDS = 960;

/** After a connection loss, the receiver's time to report its own stop. */
export const RECEIVER_STOP_GRACE_MS = 3_000;

/** Three missed ~5 s progress reports, so one late request is not a dead TV. */
export const RECEIVER_LIVENESS_WINDOW_MS = 15_000;

/** The receiver reports position only on state changes; the player counts on. */
export const MUSIC_CAST_PROGRESS_TICK_MS = 1_000;
