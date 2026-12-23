package expo.modules.mpvplayer

import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

private const val LONG_MS = 5_000L

/** Holds the queue the way mpv's core does while it builds its video output. */
private class BusyCore(queue: MpvCommandQueue) {
    private val entered = CountDownLatch(1)
    private val release = CountDownLatch(1)

    init {
        queue.run {
            entered.countDown()
            release.await()
        }
        assertTrue(entered.await(LONG_MS, TimeUnit.MILLISECONDS))
    }

    fun finish() = release.countDown()
}

class MpvCommandQueueTest {
    private val queue = MpvCommandQueue()
    private val done = CopyOnWriteArrayList<String>()

    private fun settle() = assertTrue(queue.runAndWait(LONG_MS) {})

    // The hang: coming back to a paused video, main waited for mpv to rebuild its output.
    @Test
    fun aBusyCoreHoldsUpTheCommandsAndNotTheirCaller() {
        val core = BusyCore(queue)
        queue.run { done += "load" }
        queue.run { done += "play" }
        assertEquals(emptyList<String>(), done)

        core.finish()
        settle()
        assertEquals(listOf("load", "play"), done)
    }

    @Test
    fun waitingEndsAtItsLimitAndTheTaskStillRuns() {
        val core = BusyCore(queue)
        assertFalse(queue.runAndWait(50) { done += "detach" })

        core.finish()
        settle()
        assertEquals(listOf("detach"), done)
    }

    @Test
    fun closingDropsWhatHasNotStartedAndRunsTheTeardownLast() {
        val core = BusyCore(queue)
        val tornDown = CountDownLatch(1)
        queue.run { done += "late load" }
        queue.close {
            done += "teardown"
            tornDown.countDown()
        }
        queue.run { done += "after stop" }
        assertEquals("nothing overtakes the command in progress", emptyList<String>(), done)

        core.finish()
        assertTrue(tornDown.await(LONG_MS, TimeUnit.MILLISECONDS))
        assertEquals(listOf("teardown"), done)
        assertTrue("a closed queue has nothing to wait for", queue.runAndWait(LONG_MS) { done += "detach" })
        assertEquals(listOf("teardown"), done)
    }

    // JS waits for a list of tracks: it gets one also when the player closes under it.
    @Test
    fun aReadFollowsTheCommandsBeforeItAndIsAnsweredWhenTheyAreDropped() {
        queue.run { done += "choose track" }
        queue.runAlways { done += "read" }
        settle()
        assertEquals(listOf("choose track", "read"), done)

        val core = BusyCore(queue)
        val tornDown = CountDownLatch(1)
        queue.runAlways { done += "read while closing" }
        queue.close { tornDown.countDown() }
        queue.runAlways { done += "read after" }
        core.finish()
        assertTrue(tornDown.await(LONG_MS, TimeUnit.MILLISECONDS))
        assertEquals(listOf("choose track", "read", "read after", "read while closing"), done)
    }
}

class MpvVideoSurfaceTest {
    private val queue = MpvCommandQueue()
    private val done = CopyOnWriteArrayList<String>()
    private val surface = MpvVideoSurface<String>(queue, { done += "attach $it" }, { done += "detach" })

    private fun settle() = assertTrue(queue.runAndWait(LONG_MS) {})

    private fun recover(on: String?, broken: Boolean = false) = surface.recover(on) { reattach ->
        reattach(broken)
        done += "reload"
    }

    @Test
    fun aReturnReloadsOnTheSurfaceAttachedAMomentAgo() {
        surface.attach("a")
        recover("a")
        settle()
        assertEquals(listOf("attach a", "reload"), done)
    }

    @Test
    fun aBrokenOutputGetsItsSurfaceAgainBeforeTheReload() {
        surface.attach("a")
        recover("a", broken = true)
        settle()
        assertEquals(listOf("attach a", "attach a", "reload"), done)
    }

    // SurfaceView hands out the same object for a new surface.
    @Test
    fun theSameSurfaceIsAttachedAgainAfterItWasAway() {
        surface.attach("a")
        settle()
        assertTrue(surface.detach(LONG_MS))
        surface.attach("a")
        recover("a")
        settle()
        assertEquals(listOf("attach a", "detach", "attach a", "reload"), done)
    }

    @Test
    fun onlyTheLatestSurfaceIsAttachedAfterABusyCore() {
        val core = BusyCore(queue)
        surface.attach("a")
        assertFalse(surface.detach(50))
        surface.attach("b")
        core.finish()
        settle()
        assertEquals(listOf("attach b"), done)
    }

    @Test
    fun leavingAgainCallsOffTheReload() {
        val core = BusyCore(queue)
        surface.attach("a")
        recover("a")
        assertFalse(surface.detach(50))
        core.finish()
        settle()
        assertEquals(listOf("detach"), done)
    }

    @Test
    fun aNewSurfaceIsNotReplacedByTheOneTheReloadAskedFor() {
        val core = BusyCore(queue)
        surface.attach("a")
        recover("a")
        surface.attach("b")
        core.finish()
        settle()
        assertEquals(listOf("reload", "attach b"), done)
    }

    @Test
    fun aReturnWithoutASurfaceStillReloads() {
        assertTrue(surface.detach(LONG_MS))
        recover(null)
        settle()
        assertEquals(listOf("detach", "reload"), done)
    }

    @Test
    fun nothingLateRunsOnceThePlayerStopped() {
        val core = BusyCore(queue)
        surface.attach("a")
        recover("a")
        val tornDown = CountDownLatch(1)
        queue.close { tornDown.countDown() }
        core.finish()
        assertTrue(tornDown.await(LONG_MS, TimeUnit.MILLISECONDS))
        assertEquals(emptyList<String>(), done)
    }
}
