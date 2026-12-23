package expo.modules.mpvplayer

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.security.KeyChain
import android.util.Log
import java.io.File
import java.security.KeyStore
import java.security.cert.X509Certificate
import java.util.Base64
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.TimeUnit

/**
 * The CAs the app trusts, as a PEM file for mpv's tls-ca-file: mpv opens https through FFmpeg on
 * Mbed TLS, which has no CA store on Android. The app's own requests trust the system's CAs and
 * those the user added (plugins/network_security_config.xml); AndroidCAStore lists exactly those,
 * without the ones the user turned off.
 */
internal object MpvTrustAnchors {
    private const val TAG = "MpvTrustAnchors"
    private const val FILE_NAME = "mpv-ca.pem"
    private const val EXPORT_TIMEOUT_S = 10L

    // One writer for the file.
    private val executor = Executors.newSingleThreadExecutor { task ->
        Thread(task, "mpv-ca-file").apply { isDaemon = true }
    }

    // The critical extensions Mbed TLS reads: basic constraints, key usage, extended key usage, alternative names.
    private val KNOWN_CRITICAL_EXTENSIONS = setOf("2.5.29.19", "2.5.29.15", "2.5.29.37", "2.5.29.17")
    private val SIGNATURE = Regex("SHA(1|224|256|384|512)with(RSA|ECDSA)", RegexOption.IGNORE_CASE)

    private var reused: ReusedExport? = null

    /**
     * The export for a new player, to an app-private file. It parses every CA, which takes up to a second,
     * so it runs off main and once: again only after the phone's CAs change.
     */
    @Synchronized fun export(context: Context): Future<File?> {
        val export = reused ?: context.applicationContext.let { app ->
            ReusedExport(executor) { exportTo(app.noBackupFilesDir) }.also {
                reused = it
                forgetOnChange(app, it)
            }
        }
        return export.get()
    }

    private fun exportTo(dir: File): File? {
        val startedAt = System.nanoTime()
        return write(dir, ::androidCertificates) { Log.w(TAG, it) }?.also {
            Log.i(TAG, "CA file for mpv ready in ${(System.nanoTime() - startedAt) / 1_000_000} ms")
        }
    }

    private fun forgetOnChange(app: Context, export: ReusedExport) {
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) = export.forget()
        }
        val filter = IntentFilter(KeyChain.ACTION_TRUST_STORE_CHANGED)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            app.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            app.registerReceiver(receiver, filter)
        }
    }

    /** The exported file, or null when there is none: the check stays on, so https then fails. */
    fun await(export: Future<File?>, warn: (String) -> Unit): File? = try {
        export.get(EXPORT_TIMEOUT_S, TimeUnit.SECONDS)
    } catch (e: Exception) {
        warn("No CA file for mpv (${e.message}), https streams will not open")
        null
    }

    private fun androidCertificates(): List<X509Certificate> {
        val store = KeyStore.getInstance("AndroidCAStore").apply { load(null) }
        // Sorted, so an unchanged store gives the same bytes.
        return store.aliases().toList().sorted().mapNotNull { store.getCertificate(it) as? X509Certificate }
    }

    /** Writes the CAs [read] returns; null when there is none to write. */
    fun write(dir: File, read: () -> List<X509Certificate>, warn: (String) -> Unit): File? {
        val file = File(dir, FILE_NAME)
        val temp = File(dir, "$FILE_NAME.tmp")
        return try {
            val (readable, skipped) = read().partition(::isReadableByMbedTls)
            check(readable.isNotEmpty()) { "the store has no CA" }
            if (skipped.isNotEmpty()) warn("mpv cannot use ${skipped.size} of the phone's CAs")
            val pem = pemOf(readable)
            if (!file.isFile || file.readText() != pem) {
                // Renamed into place: a player that is opening a stream never reads half a file.
                temp.writeText(pem)
                check(temp.renameTo(file)) { "could not rename ${temp.name}" }
            }
            file
        } catch (e: Exception) {
            // The previous file could still trust a CA the user removed.
            file.delete()
            temp.delete()
            warn("No CA file for mpv (${e.message}), https streams will not open")
            null
        }
    }

    /** FFmpeg refuses the whole file, and with it every https stream, when Mbed TLS cannot parse one CA in it. */
    private fun isReadableByMbedTls(certificate: X509Certificate): Boolean =
        certificate.publicKey.algorithm in setOf("RSA", "EC") &&
            SIGNATURE.matches(certificate.sigAlgName) &&
            KNOWN_CRITICAL_EXTENSIONS.containsAll(certificate.criticalExtensionOIDs.orEmpty())

    private fun pemOf(certificates: List<X509Certificate>): String {
        val encoder = Base64.getMimeEncoder(64, "\n".toByteArray())
        return certificates.joinToString("") {
            "-----BEGIN CERTIFICATE-----\n${encoder.encodeToString(it.encoded)}\n-----END CERTIFICATE-----\n"
        }
    }
}

/** One run of [export] for every player, until [forget] or a run that left no file. */
internal class ReusedExport(private val executor: ExecutorService, private val export: () -> File?) {
    private var last: Future<File?>? = null

    @Synchronized fun get(): Future<File?> {
        last?.takeIf { !it.isDone || runCatching { it.get() }.getOrNull()?.isFile == true }?.let { return it }
        return executor.submit<File?> { export() }.also { last = it }
    }

    @Synchronized fun forget() {
        last = null
    }
}
