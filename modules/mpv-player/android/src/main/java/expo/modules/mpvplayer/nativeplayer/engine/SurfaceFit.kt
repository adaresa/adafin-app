package expo.modules.mpvplayer.nativeplayer.engine

import android.view.Gravity
import android.view.SurfaceView
import android.widget.FrameLayout

/** Sizes the session's SurfaceView for the video: zoom crops the overflow, fit letterboxes. */
internal fun fitSurfaceView(
    surface: SurfaceView,
    aspectRatio: Float,
    viewWidth: Int,
    viewHeight: Int,
    zoomedToFill: Boolean,
) {
    if (viewWidth <= 0 || viewHeight <= 0 || !aspectRatio.isFinite()) return

    val viewAspectRatio = viewWidth.toFloat() / viewHeight

    val surfaceWidth: Int
    val surfaceHeight: Int
    if (zoomedToFill) {
        if (aspectRatio > viewAspectRatio) {
            surfaceHeight = viewHeight
            surfaceWidth = (viewHeight * aspectRatio).toInt()
        } else {
            surfaceWidth = viewWidth
            surfaceHeight = (viewWidth / aspectRatio).toInt()
        }
    } else {
        if (aspectRatio > viewAspectRatio) {
            surfaceWidth = viewWidth
            surfaceHeight = (viewWidth / aspectRatio).toInt()
        } else {
            surfaceHeight = viewHeight
            surfaceWidth = (viewHeight * aspectRatio).toInt()
        }
    }

    val lp = surface.layoutParams
    if (
        lp is FrameLayout.LayoutParams &&
        lp.width == surfaceWidth &&
        lp.height == surfaceHeight &&
        lp.gravity == Gravity.CENTER
    ) {
        return
    }
    surface.layoutParams = FrameLayout.LayoutParams(surfaceWidth, surfaceHeight).apply {
        gravity = Gravity.CENTER
    }
}
