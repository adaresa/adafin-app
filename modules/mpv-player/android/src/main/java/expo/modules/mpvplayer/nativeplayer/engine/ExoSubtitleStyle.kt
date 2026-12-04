package expo.modules.mpvplayer.nativeplayer.engine

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.util.Log
import android.widget.FrameLayout
import androidx.media3.common.text.Cue
import androidx.media3.ui.CaptionStyleCompat
import androidx.media3.ui.SubtitleView

/** The ExoPlayer engine's subtitle layer: its style settings and the cues it shows. */
internal class ExoSubtitleStyle(private val context: Context) {
    private companion object {
        const val TAG = "ExoPlayerEngine"
    }

    val view = SubtitleView(context).apply {
        layoutParams = FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT,
        )
    }

    private var scale: Float = 1f
    private var fontSizePct: Int? = null // 0-100
    private var bottomFraction: Float? = null
    private var alignY: String = "bottom"
    private var backgroundColor: Int = Color.argb(0, 0, 0, 0)
    private var cues: List<Cue> = emptyList()
    private var foregroundColor: Int = Color.WHITE
    private var typeface: Typeface = Typeface.SANS_SERIF
    private var borderStyle: String = "outline-and-shadow"

    /** 0-100, mpv's convention (100 = bottom), kept off the very edge. */
    fun setPosition(position: Int) {
        val clamped = position.coerceIn(0, 100)
        bottomFraction = 0.95f - (clamped / 100f) * 0.87f
        apply()
    }

    fun setScale(scale: Double) {
        this.scale = scale.toFloat()
        apply()
    }

    /** Pixels, roughly converted: SubtitleView has one bottom padding, shared with the position. */
    fun setMarginY(margin: Int) {
        val fraction = (margin / 1000f).coerceIn(0.02f, 0.95f)
        bottomFraction = fraction
        apply()
    }

    fun setAlignY(alignment: String) {
        alignY = alignment
        if (alignment != "bottom") {
            bottomFraction = null
        }
        apply()
    }

    /** The map mpv's setSubtitleStyle gets; backgroundPadding has no SubtitleView equivalent. */
    fun setStyle(config: Map<String, Any>) {
        (config["color"] as? String)?.let {
            foregroundColor = parseColor(it, foregroundColor)
        }
        (config["font"] as? String)?.let { font ->
            typeface = when (font) {
                "System", "sans-serif" -> Typeface.SANS_SERIF
                "serif" -> Typeface.SERIF
                "monospace" -> Typeface.MONOSPACE
                "opendyslexic" -> loadOpenDyslexicTypeface()
                else -> Typeface.SANS_SERIF
            }
        }
        (config["background"] as? String)?.let { bg ->
            backgroundColor = parseColor(bg, Color.argb(0, 0, 0, 0))
            // As the JS wrapper: a visible background is the box style.
            borderStyle =
                if (Color.alpha(backgroundColor) > 0) "background-box"
                else "outline-and-shadow"
        }
        apply()
    }

    fun setFontSize(size: Int) {
        fontSizePct = size
        apply()
    }

    fun setBorderStyle(style: String) {
        borderStyle = style
        apply()
    }

    fun setBackgroundColor(color: String) {
        backgroundColor = parseColor(color, backgroundColor)
        apply()
    }

    fun showCues(cues: List<Cue>) {
        this.cues = cues
        applyCues()
    }

    private fun loadOpenDyslexicTypeface(): Typeface {
        return try {
            Typeface.createFromAsset(context.assets, "fonts/OpenDyslexic-Regular.otf")
        } catch (error: Exception) {
            Log.w(TAG, "Failed to load OpenDyslexic font: ${error.message}")
            Typeface.SANS_SERIF
        }
    }

    private fun parseColor(hex: String, fallback: Int): Int {
        return try {
            when {
                hex.startsWith("#") && hex.length == 9 -> {
                    // #RRGGBBAA
                    val r = hex.substring(1, 3).toInt(16)
                    val g = hex.substring(3, 5).toInt(16)
                    val b = hex.substring(5, 7).toInt(16)
                    val a = hex.substring(7, 9).toInt(16)
                    Color.argb(a, r, g, b)
                }
                hex.startsWith("#") && hex.length == 7 -> Color.parseColor(hex)
                else -> fallback
            }
        } catch (_: Exception) {
            fallback
        }
    }

    fun apply() {
        val sv = view

        // 1.5x Media3's default matches mpv's look (sub-font-size 55 on libass's 720 canvas).
        val mpvMatchedBaseFraction = SubtitleView.DEFAULT_TEXT_SIZE_FRACTION * 1.5f
        val textSizeFraction = if (fontSizePct != null) {
            (fontSizePct!! / 100f) * mpvMatchedBaseFraction
        } else {
            mpvMatchedBaseFraction * scale
        }
        sv.setFractionalTextSize(textSizeFraction)

        val alignYFraction = when (alignY) {
            "top" -> 0.9f
            "center" -> 0.5f
            else -> 0.08f // bottom
        }
        val bottom = bottomFraction ?: alignYFraction
        sv.setBottomPaddingFraction(bottom.coerceIn(0.02f, 0.95f))

        val foreground = foregroundColor
        val edgeType: Int
        val styleBackground: Int
        when (borderStyle) {
            "background-box" -> {
                edgeType = CaptionStyleCompat.EDGE_TYPE_NONE
                styleBackground = Color.TRANSPARENT
            }
            else -> {
                edgeType = if (alignY == "center")
                    CaptionStyleCompat.EDGE_TYPE_DROP_SHADOW
                else
                    CaptionStyleCompat.EDGE_TYPE_OUTLINE
                styleBackground = Color.TRANSPARENT
            }
        }

        val style = CaptionStyleCompat(
            foreground,
            styleBackground,
            Color.TRANSPARENT,
            edgeType,
            Color.BLACK,
            typeface,
        )
        sv.setApplyEmbeddedStyles(true)
        sv.setApplyEmbeddedFontSizes(false)
        sv.setStyle(style)
        applyCues()
    }

    private fun applyCues() {
        val sv = view
        val useBackground =
            borderStyle == "background-box" && Color.alpha(backgroundColor) > 0

        val windowColor = if (useBackground) backgroundColor else Color.TRANSPARENT
        val styledCues = cues.map { cue ->
            val cueText = cue.text ?: return@map cue
            cue.buildUpon()
                .setWindowColor(windowColor)
                .setText(cueText.toString())
                .build()
        }

        sv.setCues(styledCues)
    }
}
