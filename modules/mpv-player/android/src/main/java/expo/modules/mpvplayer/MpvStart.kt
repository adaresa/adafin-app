package expo.modules.mpvplayer

import android.content.Context
import android.content.res.AssetManager
import android.os.Build
import android.system.Os
import android.util.Log
import java.io.File
import java.io.FileOutputStream
import java.util.Locale

private const val TAG = "MPVLayerRenderer"

/**
 * mpv's `start` value for a load; it outlives a `loadfile`, so every load sets it. "none", never
 * "0", from the beginning: any value seeks first, which costs Matroska two extra range requests.
 * Locale.US: mpv's time parser needs '.' as the decimal separator.
 */
internal fun mpvStartValue(startPosition: Double?): String =
    if (startPosition != null && startPosition > 0) {
        String.format(Locale.US, "%.2f", startPosition)
    } else {
        "none"
    }

// Options that keep mpv's built-in scripts from loading: each costs a thread and a Lua state per play.
private val BUILTIN_SCRIPTS_OFF = listOf(
    "ytdl" to "no",
    "load-stats-overlay" to "no",
    "load-console" to "no",
    "load-commands" to "no",
    "load-select" to "no",
    "load-context-menu" to "no",
    "load-positioning" to "no",
)

/**
 * The emulator's MediaCodec cannot bind an output surface, and H.264 then wedges the core
 * (an ANR on the next command), so it decodes in software. Only emulator-only signals count.
 */
private fun isEmulator(): Boolean {
    val hardware = Build.HARDWARE.lowercase()
    if (hardware == "goldfish" || hardware == "ranchu") return true

    val product = Build.PRODUCT
    if (product == "sdk" || product.startsWith("sdk_")) return true

    val fingerprint = Build.FINGERPRINT
    return fingerprint.startsWith("generic") ||
        fingerprint.contains("emulator", ignoreCase = true)
}

internal fun MPVLib.applyStartOptions(context: Context, voDriver: String, tvDecoder: String, isTv: Boolean) {
    val mpvDir = File(context.getExternalFilesDir(null) ?: context.filesDir, "mpv")
    if (!mpvDir.exists()) mpvDir.mkdirs()

    // Writable dirs let fontconfig keep its index, not re-walk /system/fonts on every init.
    try {
        val cacheDir = context.cacheDir.absolutePath
        val configDir = (context.getExternalFilesDir(null) ?: context.filesDir).absolutePath
        Os.setenv("XDG_CACHE_HOME", cacheDir, true)
        Os.setenv("XDG_CONFIG_HOME", configDir, true)
        Os.setenv("HOME", configDir, true)
    } catch (e: Exception) {
        Log.w(TAG, "Could not set XDG/HOME env for fontconfig: ${e.message}")
    }

    copyFontsToConfigDir(context, mpvDir)

    setOptionString("config", "yes")
    setOptionString("config-dir", mpvDir.path)

    setOptionString("vo", voDriver)
    setOptionString("gpu-context", "android")
    setOptionString("opengl-es", "yes")

    setOptionString("hwdec-codecs", "h264,hevc,mpeg4,mpeg2video,vp8,vp9,av1")

    // No cache-pause-initial (see video-start).
    // TV: the fast profile, and a decoder the source can name. A Shield opened files and then stayed
    // black on zero-copy "mediacodec"; that the decoder causes it is an untested guess.
    when {
        isEmulator() -> setOptionString("hwdec", "no")
        isTv -> {
            setOptionString("hwdec", tvDecoder)
            setOptionString("profile", "fast")
            // Backward seeks re-fetch; saves up to ~30 MiB on a low-memory box.
            setOptionString("demuxer-seekable-cache", "no")
            // Absorbs page-fault stalls (default ~0.2 s) under swap pressure.
            setOptionString("audio-buffer", "0.5")
        }
        else -> setOptionString("hwdec", "mediacodec-copy")
    }

    // Keyframe seeks: much faster on network streams.
    setOptionString("hr-seek", "no")
    setOptionString("hr-seek-framedrop", "yes")

    // Subtitles anchored to the viewport's fit rectangle, for text and ASS alike.
    setOptionString("sub-scale-with-window", "no")
    setOptionString("sub-use-margins", "yes")
    setOptionString("sub-ass-force-margins", "yes")
    setOptionString("sub-ass-scale-with-window", "no")
    setOptionString("subs-match-os-language", "yes")
    setOptionString("subs-fallback", "yes")
    setOptionString("sub-vsfilter-bidi-compat", "yes")

    setOptionString("force-window", "no")
    setOptionString("keep-open", "always")

    for ((option, value) in BUILTIN_SCRIPTS_OFF) {
        setOptionString(option, value)
    }
}

private const val MPV_FORMAT_FLAG = 3
private const val MPV_FORMAT_INT64 = 4
private const val MPV_FORMAT_DOUBLE = 5

internal fun MPVLib.observeRendererProperties() {
    observeProperty("duration", MPV_FORMAT_DOUBLE)
    observeProperty("time-pos", MPV_FORMAT_DOUBLE)
    observeProperty("pause", MPV_FORMAT_FLAG)
    observeProperty("track-list/count", MPV_FORMAT_INT64)
    observeProperty("chapter-list/count", MPV_FORMAT_INT64)
    observeProperty("paused-for-cache", MPV_FORMAT_FLAG)
    observeProperty("demuxer-cache-duration", MPV_FORMAT_DOUBLE)
    observeProperty("eof-reached", MPV_FORMAT_FLAG)
    observeProperty("video-params/w", MPV_FORMAT_INT64)
    observeProperty("video-params/h", MPV_FORMAT_INT64)
    observeProperty("video-params/rotate", MPV_FORMAT_INT64)
}

/** libass reads the system fonts, but bundled assets only from a file path. */
private fun copyFontsToConfigDir(context: Context, mpvDir: File) {
    val fontsDir = File(mpvDir, "fonts")
    if (!fontsDir.exists()) fontsDir.mkdirs()

    val customFonts = arrayOf(
        "OpenDyslexic-Regular.otf",
        "OpenDyslexic-Bold.otf",
        "OpenDyslexic-Italic.otf",
        "OpenDyslexic-BoldItalic.otf"
    )
    customFonts.forEach { fileName ->
        val file = File(fontsDir, fileName)
        if (file.exists() && file.length() > 0) return@forEach

        val tempFile = File(fontsDir, "$fileName.tmp")
        try {
            if (file.exists()) file.delete()
            if (tempFile.exists()) tempFile.delete()

            context.assets.open("fonts/$fileName", AssetManager.ACCESS_STREAMING).use { input ->
                FileOutputStream(tempFile).use { output ->
                    input.copyTo(output)
                }
            }

            if (!tempFile.renameTo(file)) {
                throw IllegalStateException("Failed to rename ${tempFile.name} to ${file.name}")
            }
        } catch (e: Exception) {
            tempFile.delete()
            Log.w(TAG, "Failed to copy custom font $fileName: ${e.message}")
        }
    }
}
