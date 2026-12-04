package expo.modules.mpvplayer.cast

/** The namespaces whose receiver callback is registered on the current Cast session. */
internal class CastChannels {
    private val namespaces = mutableSetOf<String>()

    /** Once per namespace, counted only once [register] returns: the SDK refuses one without a live connection. */
    fun register(namespace: String, register: () -> Unit) {
        if (namespace in namespaces) return
        register()
        namespaces.add(namespace)
    }

    fun remove(namespace: String): Boolean = namespaces.remove(namespace)

    fun forEach(action: (String) -> Unit) = namespaces.forEach(action)

    fun clear() = namespaces.clear()
}
