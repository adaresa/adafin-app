package expo.modules.mpvplayer

import android.graphics.ImageFormat
import android.hardware.HardwareBuffer
import android.media.ImageReader
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.util.Log
import android.view.Surface

/**
 * A surface nobody sees, for mpv while the real one is gone: without one the VO fails, the video
 * track drops and its refresh seek can restart an unindexed MKV at byte 0 (see
 * mpv-surface-loss-drops-video-track-and-seeks). Frames are dropped on arrival so the producer
 * never blocks. PRIVATE format: with RGBA_8888 an RGBX_8888 producer made every acquire throw.
 */
internal class OffscreenSurfaceSink private constructor(
    private val reader: ImageReader,
    private val thread: HandlerThread,
) {
    val surface: Surface = reader.surface

    fun release() {
        try {
            reader.setOnImageAvailableListener(null, null)
            reader.close()
        } catch (e: Exception) {
            Log.w(TAG, "Releasing the offscreen sink: ${e.message}")
        }
        thread.quitSafely()
    }

    companion object {
        private const val TAG = "OffscreenSurfaceSink"
        const val WIDTH = 64
        const val HEIGHT = 36
        private const val MAX_IMAGES = 3
        // ImageReader's documented PRIVATE usage for unread frames; EGL adds its render usage.
        internal const val CONSUMER_USAGE = HardwareBuffer.USAGE_GPU_SAMPLED_IMAGE

        /** Null below Android 10, where ImageReader cannot be a GPU target. */
        fun create(): OffscreenSurfaceSink? {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return null
            val thread = HandlerThread("mpv-offscreen-sink").apply { start() }
            return try {
                val reader = ImageReader.newInstance(
                    WIDTH,
                    HEIGHT,
                    ImageFormat.PRIVATE,
                    MAX_IMAGES,
                    CONSUMER_USAGE,
                )
                reader.setOnImageAvailableListener({ r ->
                    try {
                        r.acquireLatestImage()?.close()
                    } catch (e: Exception) {
                        // A frame dropped late: nothing to show anyway.
                    }
                }, Handler(thread.looper))
                OffscreenSurfaceSink(reader, thread)
            } catch (e: Exception) {
                Log.w(TAG, "No offscreen sink: ${e.message}")
                thread.quitSafely()
                null
            }
        }
    }
}
