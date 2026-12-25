package expo.modules.mpvplayer

/**
 * The sources that came ahead of their props, in picture in picture. The props follow, one for each
 * or only the last, when the app is back in front: they must not load again what already played.
 */
internal class SourcesAhead {
    private val urls = ArrayDeque<String>()

    fun add(url: String) {
        if (urls.lastOrNull() != url) urls.addLast(url)
    }

    /** True when this prop is one that came ahead, which it then no longer is. */
    fun caughtUp(url: String): Boolean {
        val index = urls.indexOf(url)
        if (index < 0) return false
        repeat(index + 1) { urls.removeFirst() }
        return true
    }
}
