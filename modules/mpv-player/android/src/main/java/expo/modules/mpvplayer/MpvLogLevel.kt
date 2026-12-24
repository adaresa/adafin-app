package expo.modules.mpvplayer

/**
 * How much of mpv's own log may reach logcat: nothing. libmpv-android prints every message it gets as is, and
 * they carry the session token (http-header-fields) and the stream URL with its ApiKey, even at "fatal".
 * Raise it in a local build to debug mpv itself.
 */
internal const val MPV_LOG_LEVEL = "no"

/** Asks mpv for its messages at [MPV_LOG_LEVEL] through [request] (libmpv's requestLogMessages). */
internal fun applyMpvLogLevel(request: (String) -> Int, warn: (String) -> Unit) {
    val result = request(MPV_LOG_LEVEL)
    if (result < 0) {
        warn("mpv refused log level $MPV_LOG_LEVEL ($result): its messages, stream URLs included, still reach logcat")
    }
}
