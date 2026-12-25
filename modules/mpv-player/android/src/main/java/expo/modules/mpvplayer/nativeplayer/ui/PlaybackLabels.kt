package expo.modules.mpvplayer.nativeplayer.ui

import java.math.BigDecimal

/**
 * A number as the player menus show it, without trailing zeros: 1.5 reads "1.5" and 2.0 reads
 * "2". Java's %g keeps six significant digits ("1.50000"), unlike the C one the iOS chrome
 * formats with. A point in every locale, as the JS player and the iOS chrome write it. A value
 * that is not finite falls back to its plain form instead of throwing.
 */
private fun trimmedDecimal(value: Double): String =
    if (value.isFinite()) BigDecimal.valueOf(value).stripTrailingZeros().toPlainString() else value.toString()

/** A playback rate, for the speed menus: "0.25×", "1×", "1.5×", "2×". */
internal fun speedLabel(rate: Double): String = trimmedDecimal(rate) + "×"

/** A sync offset, signed as on iOS: "-5 s", "0 s", "+0.25 s". */
internal fun syncOffsetLabel(seconds: Double): String =
    if (seconds == 0.0) "0 s" else (if (seconds > 0) "+" else "") + trimmedDecimal(seconds) + " s"

/** A time on the scrubber: "4:05", "1:02:03". */
fun formatTimeSec(seconds: Double): String {
    val total = seconds.toInt().coerceAtLeast(0)
    val hrs = total / 3600
    val mins = (total % 3600) / 60
    val secs = total % 60
    return if (hrs > 0) {
        String.format("%d:%02d:%02d", hrs, mins, secs)
    } else {
        String.format("%d:%02d", mins, secs)
    }
}
