package expo.modules.mpvplayer.cast

/** The active scan runs while JS asks for it and the app is in the foreground. Main thread only. */
internal class AppDiscovery(private val start: () -> Unit, private val stop: () -> Unit) {
    private var wanted = false
    private var foreground = true

    /** Asking again retries a start that found no Cast context yet. */
    fun want() {
        wanted = true
        if (foreground) start()
    }

    fun release() {
        if (!wanted) return
        wanted = false
        if (foreground) stop()
    }

    fun foreground() {
        if (foreground) return
        foreground = true
        if (wanted) start()
    }

    fun background() {
        if (!foreground) return
        foreground = false
        if (wanted) stop()
    }
}
