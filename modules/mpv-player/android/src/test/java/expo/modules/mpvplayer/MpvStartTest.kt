package expo.modules.mpvplayer

import java.util.Locale
import org.junit.Assert.assertEquals
import org.junit.Test

class MpvStartTest {
    // "0" made mpv seek to the start, and fetch a Matroska file's index from
    // its end, before the first frame of a film played from the beginning.
    @Test fun aFilmFromItsBeginningAsksForNoSeek() {
        assertEquals("none", mpvStartValue(null))
        assertEquals("none", mpvStartValue(0.0))
    }

    @Test fun aResumeStartsWhereItWasLeft() {
        assertEquals("754.50", mpvStartValue(754.5))
    }

    @Test fun aResumeIsWrittenWithADotWhateverTheLocale() {
        val before = Locale.getDefault()
        Locale.setDefault(Locale.GERMANY)
        try {
            assertEquals("12.25", mpvStartValue(12.25))
        } finally {
            Locale.setDefault(before)
        }
    }
}
