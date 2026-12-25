package expo.modules.mpvplayer

import org.junit.Assert.assertEquals
import org.junit.Test

class MpvTvDecoderTest {
    @Test
    fun aSourceWithoutOneStartsOnTheCopyingDecoder() {
        assertEquals("mediacodec-copy", resolveMpvTvDecoder(null))
    }

    @Test
    fun theDecoderTheSourceNamesIsUsed() {
        assertEquals("mediacodec", resolveMpvTvDecoder("mediacodec"))
        assertEquals("no", resolveMpvTvDecoder("no"))
    }

    @Test
    fun anUnknownDecoderStartsOnTheDefault() {
        assertEquals("mediacodec-copy", resolveMpvTvDecoder("vaapi"))
        assertEquals("mediacodec-copy", resolveMpvTvDecoder(""))
    }
}
