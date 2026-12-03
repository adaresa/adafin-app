package expo.modules.mpvplayer

import android.content.Context
import dev.jdtech.mpv.MPVLib as LibMPV

/**
 * Per-instance wrapper around the dev.jdtech.mpv.MPVLib class.
 *
 * libmpv 1.0 exposes an instance-based API: each `LibMPV.create(ctx)` returns
 * a fresh, independent handle, and each player creates its own (Findroid
 * pattern). The player destroys it when it closes ([destroy]): a handle that
 * is only dropped is never freed, since libmpv holds it in native state, and
 * every play then kept a whole mpv core (about 75 MB of native heap and its
 * Lua script threads on a phone, Dec 2026). libmpv's destroy has no guard of
 * its own against a call on another thread, so every call here goes through
 * [MpvHandleGuard] and does nothing once the handle is gone.
 */
class MPVLib private constructor(private val instance: LibMPV) {

    // Event observer interface — mirrors dev.jdtech.mpv.MPVLib.EventObserver
    // so MPVLayerRenderer implements a stable, wrapper-owned signature.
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

    // Library event observer that forwards LibMPV callbacks to our observers.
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

    /**
     * Frees the native handle: mpv's core, decoders, demuxer cache and script
     * threads. Blocks until mpv has shut down, so call it off the main thread,
     * after the last command. Safe to call more than once.
     */
    fun destroy() {
        guard.destroy { instance.destroy() }
    }

    companion object {
        /**
         * Create a fresh mpv handle. Each call returns an independent instance —
         * do not share across players. Attach exactly one [EventObserver] per
         * player via [addObserver].
         */
        fun create(context: Context): MPVLib {
            val lib = LibMPV.create(context)
                ?: throw IllegalStateException("LibMPV.create returned null")
            val wrapper = MPVLib(lib)
            // The libObserver is attached for the lifetime of this MPVLib
            // instance and forwards every LibMPV callback to our observers
            // list. Player-specific observers are added/removed via
            // addObserver/removeObserver.
            lib.addObserver(wrapper.libObserver)
            return wrapper
        }

        // mpv_error MPV_ERROR_UNINITIALIZED: what a call on a destroyed handle returns.
        const val MPV_ERROR_UNINITIALIZED = -3

        // MPV Event IDs (kept here so observers can reference them without
        // holding a reference to an instance).
        const val MPV_EVENT_NONE = 0
        const val MPV_EVENT_SHUTDOWN = 1
        const val MPV_EVENT_LOG_MESSAGE = 2
        const val MPV_EVENT_GET_PROPERTY_REPLY = 3
        const val MPV_EVENT_SET_PROPERTY_REPLY = 4
        const val MPV_EVENT_COMMAND_REPLY = 5
        const val MPV_EVENT_START_FILE = 6
        const val MPV_EVENT_END_FILE = 7
        const val MPV_EVENT_FILE_LOADED = 8
        const val MPV_EVENT_IDLE = 11
        const val MPV_EVENT_TICK = 14
        const val MPV_EVENT_CLIENT_MESSAGE = 16
        const val MPV_EVENT_VIDEO_RECONFIG = 17
        const val MPV_EVENT_AUDIO_RECONFIG = 18
        const val MPV_EVENT_SEEK = 20
        const val MPV_EVENT_PLAYBACK_RESTART = 21
        const val MPV_EVENT_PROPERTY_CHANGE = 22
        const val MPV_EVENT_QUEUE_OVERFLOW = 24

        // End file reason
        const val MPV_END_FILE_REASON_EOF = 0
        const val MPV_END_FILE_REASON_STOP = 2
        const val MPV_END_FILE_REASON_QUIT = 3
        const val MPV_END_FILE_REASON_ERROR = 4
        const val MPV_END_FILE_REASON_REDIRECT = 5
    }
}
