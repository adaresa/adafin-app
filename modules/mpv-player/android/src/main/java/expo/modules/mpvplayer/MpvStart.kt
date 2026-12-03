package expo.modules.mpvplayer

import java.util.Locale

/**
 * mpv's `start` value for a load. `start` outlives a `loadfile`, so every load
 * sets it. A file played from its beginning gets "none", not "0": any start
 * value makes mpv seek before the first frame, and on a Matroska stream that
 * seek fetches the index from the end of the file first, two extra HTTP range
 * requests (each a new connection) before anything plays.
 *
 * mpv's time parser needs '.' as the decimal separator, hence Locale.US.
 */
internal fun mpvStartValue(startPosition: Double?): String =
    if (startPosition != null && startPosition > 0) {
        String.format(Locale.US, "%.2f", startPosition)
    } else {
        "none"
    }
