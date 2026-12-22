package expo.modules.mpvplayer

import android.util.Log
import java.util.concurrent.CountDownLatch
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * One mpv handle's commands, in order and off the main thread. A command waits for mpv's core, which
 * a slow device keeps busy for seconds while it builds the video output: on main that was an ANR.
 */
internal class MpvCommandQueue(
    private val executor: ExecutorService = Executors.newSingleThreadExecutor { task ->
        Thread(task, "mpv-commands").apply { isDaemon = true }
    },
) {
    // Guards closed against a task handed over after close() shut the executor down.
    private val lock = Any()
    @Volatile private var closed = false

    /** Does nothing once closed, also for a task still waiting its turn. */
    fun run(task: () -> Unit) {
        enqueue(task) {}
    }

    /** Runs [task] after the commands before it, or once those are dropped: it always runs. */
    fun runAlways(task: () -> Unit) {
        enqueue({}) { guarded(task) }
    }

    /** Waits for [task] and those before it, at most [timeoutMs]; false when that ran out. */
    fun runAndWait(timeoutMs: Long, task: () -> Unit): Boolean {
        val done = CountDownLatch(1)
        enqueue(task) { done.countDown() }
        return done.await(timeoutMs, TimeUnit.MILLISECONDS)
    }

    /** Drops what has not started, then runs [last] after the task in progress. */
    fun close(last: () -> Unit) {
        synchronized(lock) {
            if (closed) return
            closed = true
            executor.execute { guarded(last) }
            executor.shutdown()
        }
    }

    private fun enqueue(task: () -> Unit, finished: () -> Unit) {
        synchronized(lock) {
            if (closed) {
                finished()
                return
            }
            executor.execute {
                try {
                    if (!closed) guarded(task)
                } finally {
                    finished()
                }
            }
        }
    }

    private fun guarded(task: () -> Unit) {
        try {
            task()
        } catch (e: Exception) {
            Log.e("MpvCommandQueue", "mpv command failed: ${e.message}", e)
        }
    }
}
