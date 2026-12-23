package expo.modules.mpvplayer

import java.io.File
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.util.concurrent.CompletableFuture
import java.util.concurrent.Executors
import okhttp3.tls.HeldCertificate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class MpvTrustAnchorsTest {
    @get:Rule
    val dir = TemporaryFolder()

    private val warnings = mutableListOf<String>()
    private val systemCa = ca("System CA") { rsa2048() }
    private val userCa = ca("User CA") { ecdsa256() }

    private fun ca(name: String, key: HeldCertificate.Builder.() -> Unit): X509Certificate =
        HeldCertificate.Builder().commonName(name).certificateAuthority(0).apply(key).build().certificate

    private fun write(read: () -> List<X509Certificate>) = MpvTrustAnchors.write(dir.root, read, warnings::add)

    private fun readBack(file: File?): List<X509Certificate>? = file?.inputStream()?.use { input ->
        CertificateFactory.getInstance("X.509").generateCertificates(input).map { it as X509Certificate }
    }

    @Test fun writesEveryCaAsPem() {
        assertEquals(listOf(systemCa, userCa), readBack(write { listOf(systemCa, userCa) }))
        assertEquals(emptyList<String>(), warnings)
    }

    // One CA that Mbed TLS cannot parse makes FFmpeg refuse the file, and with it every https stream.
    @Test fun leavesOutACaMbedTlsCannotRead() {
        val odd = object : X509CertificateDouble(systemCa) {
            // Name constraints, as a company's own CA may carry them.
            override fun getCriticalExtensionOIDs() = setOf("2.5.29.19", "2.5.29.30")
        }
        val edwards = object : X509CertificateDouble(systemCa) {
            override fun getSigAlgName() = "Ed25519"
        }

        assertEquals(listOf(userCa), readBack(write { listOf(odd, userCa, edwards) }))
        assertEquals(1, warnings.size)
    }

    @Test fun dropsACaTheUserRemoved() {
        write { listOf(systemCa, userCa) }

        assertEquals(listOf(systemCa), readBack(write { listOf(systemCa) }))
    }

    // The previous file could still trust a removed CA: https fails instead, and the log says why.
    @Test fun leavesNoFileWhenTheStoreGivesNoCa() {
        for (read in listOf<() -> List<X509Certificate>>({ error("keystore unavailable") }, { emptyList() })) {
            write { listOf(systemCa) }

            assertNull(write(read))
            assertFalse(File(dir.root, "mpv-ca.pem").exists())
        }
        assertEquals(2, warnings.size)
    }

    @Test fun anExportThatDiedGivesNoFile() {
        val export = CompletableFuture<File?>().apply { completeExceptionally(OutOfMemoryError("pem")) }

        assertNull(MpvTrustAnchors.await(export, warnings::add))
        assertEquals(1, warnings.size)
    }

    // Parsing every CA delays a player's first load, so the next players take the same file.
    @Test fun exportsOnceUntilTheStoreChanges() {
        val executor = Executors.newSingleThreadExecutor()
        var runs = 0
        val export = ReusedExport(executor) {
            runs++
            write { listOf(systemCa) }
        }
        try {
            val file = export.get().get()
            assertEquals(file, export.get().get())
            assertEquals(1, runs)

            export.forget()
            export.get().get()
            assertEquals(2, runs)

            file!!.delete()
            assertTrue(export.get().get()!!.isFile)
            assertEquals(3, runs)
        } finally {
            executor.shutdown()
        }
    }

    @Test fun triesAgainAfterAnExportThatFailed() {
        val executor = Executors.newSingleThreadExecutor()
        val results = ArrayDeque<() -> File?>(listOf({ null }, { error("no memory") }, { write { listOf(systemCa) } }))
        val export = ReusedExport(executor) { results.removeFirst()() }
        try {
            assertNull(export.get().get())
            assertTrue(runCatching { export.get().get() }.isFailure)
            assertTrue(export.get().get()!!.isFile)
        } finally {
            executor.shutdown()
        }
    }
}
