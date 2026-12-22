package expo.modules.mpvplayer

import java.util.concurrent.atomic.AtomicLong

/**
 * Which surface mpv draws on. The calls come from main and the work runs on [queue], where only the
 * latest call counts: a surface that came and went meanwhile is never attached.
 */
internal class MpvVideoSurface<S : Any>(
    private val queue: MpvCommandQueue,
    private val attachNow: (S) -> Unit,
    private val detachNow: () -> Unit,
) {
    private val latest = AtomicLong()
    @Volatile private var present = false
    // Queue only.
    private var attached = false

    fun attach(surface: S) {
        val request = latest.incrementAndGet()
        present = true
        queue.run { if (request == latest.get()) attachOnQueue(surface) }
    }

    /**
     * Waits, since Android frees the surface when surfaceDestroyed returns, but not for ever.
     * False when mpv had not let go of it in time.
     */
    fun detach(timeoutMs: Long): Boolean {
        val request = latest.incrementAndGet()
        present = false
        return queue.runAndWait(timeoutMs) {
            if (request == latest.get()) {
                attached = false
                detachNow()
            }
        }
    }

    /**
     * Runs [work] on the queue, with a function that puts [surface] back. That leaves an attached one
     * alone unless told the output is broken: attaching again rebuilds the whole output.
     * Nothing runs when the surface went away in the meantime; the next return asks again.
     */
    fun recover(surface: S?, work: (reattach: (broken: Boolean) -> Unit) -> Unit) {
        val request = latest.get()
        queue.run {
            val unchanged = request == latest.get()
            if (surface != null && !unchanged && !present) return@run
            work { broken ->
                if (surface != null && unchanged && (broken || !attached)) attachOnQueue(surface)
            }
        }
    }

    private fun attachOnQueue(surface: S) {
        attachNow(surface)
        attached = true
    }
}
