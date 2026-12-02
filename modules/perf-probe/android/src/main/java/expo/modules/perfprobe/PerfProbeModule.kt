package expo.modules.perfprobe

import android.content.Context
import android.hardware.display.DisplayManager
import android.os.Build
import android.os.Debug
import android.os.Process
import android.os.SystemClock
import android.view.Choreographer
import android.view.Display
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.math.roundToLong

/**
 * What the performance trace (utils/perf/trace.ts) cannot read from
 * JavaScript: how long ago the process started, its memory, and display
 * frames. Only a build with the trace turned on calls it.
 */
class PerfProbeModule : Module() {
  private val frames = FrameCounter()

  override fun definition() = ModuleDefinition {
    Name("PerfProbe")

    // From when the launch was requested (Android 13+), else from when the
    // process was forked: the closer each version offers to the user's tap.
    Function("msSinceProcessStart") {
      val start =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          Process.getStartRequestedElapsedRealtime()
        } else {
          Process.getStartElapsedRealtime()
        }
      (SystemClock.elapsedRealtime() - start).toDouble()
    }

    Function("isPrewarmed") { false }

    // Total PSS, what `dumpsys meminfo` reports as TOTAL PSS.
    Function("memoryFootprintBytes") {
      val info = Debug.MemoryInfo()
      Debug.getMemoryInfo(info)
      info.totalPss.toDouble() * 1024.0
    }

    AsyncFunction("startFrameCount") {
      frames.start(frameIntervalNanos())
      Unit
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("stopFrameCount") {
      frames.stop()
    }.runOnQueue(Queues.MAIN)
  }

  private fun frameIntervalNanos(): Long {
    val context = appContext.reactContext ?: return DEFAULT_FRAME_NANOS
    val displays = context.getSystemService(Context.DISPLAY_SERVICE) as? DisplayManager
    val rate = displays?.getDisplay(Display.DEFAULT_DISPLAY)?.refreshRate ?: 0f
    return if (rate > 0f) (1_000_000_000.0 / rate).roundToLong() else DEFAULT_FRAME_NANOS
  }

  private companion object {
    const val DEFAULT_FRAME_NANOS = 16_666_667L
  }
}

/**
 * Counts frames with Choreographer. A frame that comes later than one
 * interval means the main thread missed frames; each interval it skipped
 * counts as one dropped frame. The interval is the one frames actually arrive
 * at (their median gap): a 120 Hz panel can run the app at 60 Hz while the
 * display reports 120. Only touched on the main thread.
 */
private class FrameCounter : Choreographer.FrameCallback {
  private var running = false
  private var displayIntervalNanos = 16_666_667L
  private var startedAt = 0L
  private var lastFrame = 0L
  private var frames = 0
  private val gaps = ArrayList<Long>()

  fun start(interval: Long) {
    displayIntervalNanos = interval
    startedAt = System.nanoTime()
    lastFrame = 0L
    frames = 0
    gaps.clear()
    if (!running) {
      running = true
      Choreographer.getInstance().postFrameCallback(this)
    }
  }

  override fun doFrame(frameTimeNanos: Long) {
    if (!running) return
    if (lastFrame > 0L) gaps.add(frameTimeNanos - lastFrame)
    lastFrame = frameTimeNanos
    frames += 1
    Choreographer.getInstance().postFrameCallback(this)
  }

  fun stop(): Map<String, Double> {
    running = false
    Choreographer.getInstance().removeFrameCallback(this)
    val seconds = if (startedAt > 0L) (System.nanoTime() - startedAt) / 1e9 else 0.0
    startedAt = 0L
    val sorted = gaps.sorted()
    val interval = if (sorted.isEmpty()) displayIntervalNanos else sorted[sorted.size / 2]
    var dropped = 0L
    for (gap in gaps) {
      val missed = (gap.toDouble() / interval).roundToLong() - 1
      if (missed > 0) dropped += missed
    }
    return mapOf(
      "seconds" to seconds,
      "frames" to frames.toDouble(),
      "dropped" to dropped.toDouble(),
      "longestFrameMs" to (sorted.lastOrNull() ?: 0L) / 1e6,
      "frameIntervalMs" to interval / 1e6,
    )
  }
}
