package expo.modules.mpvplayer

import java.util.concurrent.locks.ReentrantReadWriteLock
import kotlin.concurrent.read
import kotlin.concurrent.write

/**
 * Keeps calls off an mpv handle once it is being destroyed.
 *
 * libmpv's `destroy()` frees the native instance, and its JNI methods read
 * that pointer without a check: a call still running on another thread (a
 * surface-size update, a property read from the UI thread) or one made after
 * it would touch freed memory. Every call runs under the read lock; [destroy]
 * marks the handle gone under the write lock, which waits for the calls in
 * flight, and only then frees it, outside the lock: libmpv's destroy joins its
 * event thread, whose callbacks may call back in, and they must find the mark,
 * not a lock held by the thread waiting for them.
 */
class MpvHandleGuard {
    private val lock = ReentrantReadWriteLock()
    private var destroyed = false

    val isDestroyed: Boolean
        get() = lock.read { destroyed }

    /** Runs [block] on the live handle, or returns [whenDestroyed] once it is gone. */
    fun <T> use(whenDestroyed: T, block: () -> T): T = lock.read {
        if (destroyed) whenDestroyed else block()
    }

    /** Marks the handle gone, then runs [free] once; later calls do nothing. */
    fun destroy(free: () -> Unit) {
        val first = lock.write {
            if (destroyed) {
                false
            } else {
                destroyed = true
                true
            }
        }
        if (first) free()
    }
}
