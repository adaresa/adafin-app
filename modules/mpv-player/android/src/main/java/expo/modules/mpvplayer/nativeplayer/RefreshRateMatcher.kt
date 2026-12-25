package expo.modules.mpvplayer.nativeplayer

import android.app.Activity
import android.util.Log
import android.view.Display
import expo.modules.mpvplayer.DeviceKind
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * Picks the display mode whose refresh rate matches the content's frame rate. MKV direct play
 * gives the platform no frame rate, so the vendor's HDMI frame-rate adaptation fires on the codec's
 * default and 25 fps stays on a 60 Hz panel (see amlogic-boxes). jellyfin-androidtv does the same.
 */
object RefreshRateMatcher {

    // The content rate and its multiples; 2.5 maps 24 fps onto a 60 Hz panel.
    private val MULTIPLES = floatArrayOf(1f, 2f, 2.5f, 3f, 4f)

    // 59.94 fps on 60 Hz, or 29.97: one frame repeats about every 16 seconds.
    private const val SAME_RATE = 0.1

    // A near-integer multiple matches (25 → 50, 23.976 → 24), with a tolerance that grows with the
    // content clock's drift. Deliberately NOT nearest-match, which would pull 25 fps onto 24 Hz.
    private fun tolerance(multiple: Float) = 0.5f + 0.02f * multiple

    /** 30 fps on 60 Hz: a switch would only turn the screen black. 24 fps on 60 Hz judders. */
    private fun showsEveryFrameEvenly(refreshRate: Float, contentFrameRate: Double): Boolean {
        val times = (refreshRate / contentFrameRate).roundToInt()
        return times >= 1 && abs(refreshRate - contentFrameRate * times) <= SAME_RATE
    }

    /**
     * The best supported mode at the current resolution, or null when none qualifies. At the
     * lowest multiple the active mode wins, then the closest rate, so 59.94 fps does not land on a
     * 60 Hz mode that merely lists earlier.
     */
    fun pickMode(display: Display, contentFrameRate: Double): Display.Mode? {
        val id = pickModeId(
            display.mode.toCandidate(),
            display.supportedModes.map { it.toCandidate() },
            contentFrameRate,
        ) ?: return null
        return display.supportedModes.firstOrNull { it.modeId == id }
    }

    private fun Display.Mode.toCandidate() =
        ModeCandidate(modeId, physicalWidth, physicalHeight, refreshRate)

    internal fun pickModeId(
        current: ModeCandidate,
        supported: List<ModeCandidate>,
        contentFrameRate: Double,
    ): Int? {
        if (contentFrameRate <= 0.0) return null
        if (showsEveryFrameEvenly(current.refreshRate, contentFrameRate)) return current.modeId
        var best: ModeCandidate? = null
        var bestMultiple = Float.MAX_VALUE
        var bestDistance = Float.MAX_VALUE
        var bestIsCurrent = false
        for (mode in supported) {
            if (mode.width != current.width || mode.height != current.height) continue
            // Lowest multiple wins: lower multiples drift less. The first hit ends this mode's scan.
            for (multiple in MULTIPLES) {
                val target = (contentFrameRate * multiple).toFloat()
                val distance = abs(mode.refreshRate - target)
                if (distance > tolerance(multiple)) continue
                val isCurrent = mode.modeId == current.modeId
                val better =
                    multiple < bestMultiple ||
                        (multiple == bestMultiple && !bestIsCurrent &&
                            (isCurrent || distance < bestDistance))
                if (better) {
                    best = mode
                    bestMultiple = multiple
                    bestDistance = distance
                    bestIsCurrent = isCurrent
                }
                break
            }
        }
        return best?.modeId
    }
}

internal data class ModeCandidate(
    val modeId: Int,
    val width: Int,
    val height: Int,
    val refreshRate: Float,
)

/**
 * A session's display mode: switched to suit the content before the engine loads, through the
 * window's preferredDisplayModeId (Surface.setFrameRate() only drives seamless switches, and TV
 * panels switch non-seamlessly), and handed back to the system on restore.
 */
internal class DisplayModeSwitcher(private val hostActivity: () -> Activity?) {
    private companion object {
        const val TAG = "NativePlayerSession"
    }

    private var originalPreferredDisplayModeId: Int? = null

    fun matchContentFrameRate(contentFrameRate: Double) {
        val activity = hostActivity() ?: run {
            Log.i(TAG, "Refresh-rate match: no host activity, display left as it is")
            return
        }
        // The setting is Android TV only: enforced where it acts, not just in the settings UI.
        if (!DeviceKind.isTelevision(activity)) {
            Log.i(TAG, "Refresh-rate match: not a TV, display left as it is")
            return
        }
        try {
            val display = activity.windowManager.defaultDisplay ?: run {
                Log.i(TAG, "Refresh-rate match: the window has no display yet")
                return
            }
            val current = display.mode
            val candidate = RefreshRateMatcher.pickMode(display, contentFrameRate)
            if (candidate == null) {
                // The evidence when jellyfin-androidtv switches for a rate this does not. A
                // preference an earlier stream set is restored, not kept at the wrong rate.
                Log.i(
                    TAG,
                    "Refresh-rate match: no mode for " + contentFrameRate + " fps" +
                        "; current " + current.modeId + "@" + current.refreshRate + "Hz" +
                        "; supported " + display.supportedModes.joinToString(
                            prefix = "[", postfix = "]",
                        ) { m ->
                            m.modeId.toString() + "@" + m.refreshRate + "Hz " +
                                m.physicalWidth + "x" + m.physicalHeight
                        },
                )
                restore()
                return
            }
            if (candidate.modeId == current.modeId) {
                Log.i(
                    TAG,
                    "Refresh-rate match: active mode " + current.modeId + "@" +
                        current.refreshRate + "Hz already suits " + contentFrameRate + " fps",
                )
                return
            }
            val attributes = activity.window.attributes
            if (originalPreferredDisplayModeId == null) {
                originalPreferredDisplayModeId = attributes.preferredDisplayModeId
            }
            attributes.preferredDisplayModeId = candidate.modeId
            activity.window.attributes = attributes
            Log.i(
                TAG,
                "Matched display mode " + candidate.modeId + " (" + candidate.refreshRate +
                    " Hz) to " + contentFrameRate + " fps"
            )
        } catch (e: Exception) {
            // A refused mode switch must never take playback down with it.
            Log.w(TAG, "Display mode match failed", e)
        }
    }

    fun restore() {
        val original = originalPreferredDisplayModeId ?: return
        originalPreferredDisplayModeId = null
        val activity = hostActivity() ?: return
        try {
            val attributes = activity.window.attributes
            attributes.preferredDisplayModeId = original
            activity.window.attributes = attributes
        } catch (e: Exception) {
            Log.w(TAG, "Refresh-rate match: restoring the display mode failed", e)
        }
    }
}
