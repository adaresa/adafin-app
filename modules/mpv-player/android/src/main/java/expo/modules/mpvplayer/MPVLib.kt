package expo.modules.mpvplayer

import android.content.Context
import android.util.Log
import dev.jdtech.mpv.MPVLib as LibMPV

/**
 * One libmpv handle per player, destroyed when the player closes: a dropped handle is never freed
 * (see mpv-on-android). libmpv's destroy has no guard against a call on another thread, so every
 * call goes through [MpvHandleGuard] and does nothing once the handle is gone.
 */
class MPVLib private constructor(private val instance: LibMPV) {

    // Mirrors dev.jdtech.mpv.MPVLib.EventObserver, so the renderer implements a wrapper-owned signature.
    interface EventObserver {
        fun eventProperty(property: String)
        fun eventProperty(property: String, value: Long)
        fun eventProperty(property: String, value: Boolean)
        fun eventProperty(property: String, value: String)
        fun eventProperty(property: String, value: Double)
        fun event(eventId: Int)
    }

    private val observers = MpvObservers<EventObserver>()

    private val guard = MpvHandleGuard()

    private val libObserver = object : LibMPV.EventObserver {
        override fun eventProperty(property: String) =
            observers.dispatch { it.eventProperty(property) }

        override fun eventProperty(property: String, value: Long) =
            observers.dispatch { it.eventProperty(property, value) }

        override fun eventProperty(property: String, value: Boolean) =
            observers.dispatch { it.eventProperty(property, value) }

        override fun eventProperty(property: String, value: String) =
            observers.dispatch { it.eventProperty(property, value) }

        override fun eventProperty(property: String, value: Double) =
            observers.dispatch { it.eventProperty(property, value) }

        override fun event(eventId: Int) =
            observers.dispatch { it.event(eventId) }
    }

    fun addObserver(observer: EventObserver) = observers.add(observer)

    fun removeObserver(observer: EventObserver) = observers.remove(observer)

    fun initialize() {
        guard.use(Unit) { instance.init() }
    }

    fun attachSurface(surface: android.view.Surface) {
        guard.use(Unit) { instance.attachSurface(surface) }
    }

    fun detachSurface() {
        guard.use(Unit) { instance.detachSurface() }
    }

    fun command(cmd: Array<String>) {
        guard.use(Unit) { instance.command(cmd) }
    }

    fun setOptionString(name: String, value: String): Int {
        return guard.use(MPV_ERROR_UNINITIALIZED) { instance.setOptionString(name, value) }
    }

    fun getPropertyInt(name: String): Int? = try {
        guard.use(null) { instance.getPropertyInt(name) }
    } catch (e: Exception) { null }

    fun getPropertyDouble(name: String): Double? = try {
        guard.use(null) { instance.getPropertyDouble(name) }
    } catch (e: Exception) { null }

    fun getPropertyBoolean(name: String): Boolean? = try {
        guard.use(null) { instance.getPropertyBoolean(name) }
    } catch (e: Exception) { null }

    fun getPropertyString(name: String): String? = try {
        guard.use(null) { instance.getPropertyString(name) }
    } catch (e: Exception) { null }

    fun setPropertyInt(name: String, value: Int) {
        guard.use(Unit) { instance.setPropertyInt(name, value) }
    }

    fun setPropertyDouble(name: String, value: Double) {
        guard.use(Unit) { instance.setPropertyDouble(name, value) }
    }

    fun setPropertyBoolean(name: String, value: Boolean) {
        guard.use(Unit) { instance.setPropertyBoolean(name, value) }
    }

    fun setPropertyString(name: String, value: String) {
        guard.use(Unit) { instance.setPropertyString(name, value) }
    }

    fun observeProperty(name: String, format: Int) {
        guard.use(Unit) { instance.observeProperty(name, format) }
    }

    /** Frees the native handle. Blocks until mpv has shut down: off main, after the last command. */
    fun destroy() {
        guard.destroy { instance.destroy() }
    }

    companion object {
        /** A fresh handle, never shared across players, with one [EventObserver] per player. */
        fun create(context: Context): MPVLib {
            val lib = LibMPV.create(context)
                ?: throw IllegalStateException("LibMPV.create returned null")
            // Before any option or command, so none of mpv's messages reach logcat.
            applyMpvLogLevel(lib::requestLogMessages) { Log.w(TAG, it) }
            val wrapper = MPVLib(lib)
            lib.addObserver(wrapper.libObserver)
            return wrapper
        }

        private const val TAG = "MPVLib"

        // mpv_error MPV_ERROR_UNINITIALIZED: what a call on a destroyed handle returns.
        const val MPV_ERROR_UNINITIALIZED = -3

        const val MPV_EVENT_SHUTDOWN = 1
        const val MPV_EVENT_START_FILE = 6
        const val MPV_EVENT_END_FILE = 7
        const val MPV_EVENT_FILE_LOADED = 8
        const val MPV_EVENT_IDLE = 11
        const val MPV_EVENT_SEEK = 20
        const val MPV_EVENT_PLAYBACK_RESTART = 21
    }
}
