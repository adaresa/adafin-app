package expo.modules.mpvplayer

import org.junit.Assert.assertEquals
import org.junit.Test

class MpvTlsOptionsTest {
    private val set = mutableListOf<Pair<String, String>>()
    private val warnings = mutableListOf<String>()
    private val record: (String, String) -> Int = { name, value -> set.add(name to value); 0 }

    // mpv 0.41 checks no certificate unless told to: any server could pose as the user's.
    @Test fun checksCertificatesAgainstTheAppsCas() {
        checkMpvCertificates(record, warnings::add)
        trustMpvCas("/data/mpv-ca.pem", record, warnings::add)

        assertEquals(listOf("tls-verify" to "yes", "tls-ca-file" to "/data/mpv-ca.pem"), set)
        assertEquals(emptyList<String>(), warnings)
    }

    @Test fun keepsCheckingWithoutACaFile() {
        checkMpvCertificates(record, warnings::add)
        trustMpvCas(null, record, warnings::add)

        assertEquals(listOf("tls-verify" to "yes"), set)
    }

    @Test fun saysWhenMpvRefusesAnOption() {
        checkMpvCertificates({ _, _ -> -5 }, warnings::add)
        trustMpvCas("/data/mpv-ca.pem", { _, _ -> -5 }, warnings::add)

        assertEquals(2, warnings.size)
    }
}
