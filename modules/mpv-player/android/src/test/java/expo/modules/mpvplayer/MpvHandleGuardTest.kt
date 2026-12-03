package expo.modules.mpvplayer

import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class MpvHandleGuardTest {
    @Test
    fun runsCallsUntilDestroyedThenReturnsTheFallback() {
        val guard = MpvHandleGuard()

        assertEquals(1, guard.use(-3) { 1 })
        guard.destroy {}

        var ran = false
        assertEquals(-3, guard.use(-3) { ran = true; 1 })
        assertFalse(ran)
        assertTrue(guard.isDestroyed)
    }

    @Test
    fun freesTheHandleOnlyOnce() {
        val guard = MpvHandleGuard()
        val frees = AtomicInteger()

        guard.destroy { frees.incrementAndGet() }
        guard.destroy { frees.incrementAndGet() }

        assertEquals(1, frees.get())
    }

    @Test
    fun waitsForACallInFlightBeforeFreeing() {
        val guard = MpvHandleGuard()
        val callStarted = CountDownLatch(1)
        val releaseCall = CountDownLatch(1)
        val order = StringBuffer()

        val caller = thread {
            guard.use(Unit) {
                callStarted.countDown()
                releaseCall.await(5, TimeUnit.SECONDS)
                order.append("call;")
            }
        }
        assertTrue(callStarted.await(5, TimeUnit.SECONDS))
        val destroyer = thread { guard.destroy { order.append("free;") } }
        // The free must not start while the call is still running.
        Thread.sleep(100)
        assertEquals("", order.toString())
        releaseCall.countDown()
        caller.join(5_000)
        destroyer.join(5_000)

        assertEquals("call;free;", order.toString())
    }

    @Test
    fun aCallbackDuringTheFreeFindsTheHandleGoneInsteadOfDeadlocking() {
        // libmpv's destroy joins its event thread; a callback on that thread
        // that calls back in must return at once, not wait on the destroyer.
        val guard = MpvHandleGuard()
        var callbackResult: Int? = null

        guard.destroy {
            val eventThread = thread { callbackResult = guard.use(-3) { 1 } }
            eventThread.join(5_000)
            assertFalse(eventThread.isAlive)
        }

        assertEquals(-3, callbackResult)
    }
}
