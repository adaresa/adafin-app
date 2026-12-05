package expo.modules.mpvplayer

/** mpv `sub-font` for a font setting. "System" is mpv's default: an empty one leaves libass picking per glyph. */
internal fun mpvSubtitleFont(font: String): String = when (font) {
    "System" -> "sans-serif"
    "sans-serif" -> "Roboto"
    "serif" -> "Noto Serif"
    "monospace" -> "Droid Sans Mono"
    "opendyslexic" -> "OpenDyslexic"
    else -> font
}

/** The subtitle appearance settings: size, color, font and the background box or outline. */
internal fun MPVLib.applySubtitleStyle(config: Map<String, Any>) {
    val isDyslexic = (config["font"] as? String) == "opendyslexic"

    (config["fontSize"] as? Number)?.let {
        val size = if (isDyslexic) it.toInt() + 20 else it.toInt()
        setPropertyInt("sub-font-size", size)
    }

    (config["color"] as? String)?.let {
        setPropertyString("sub-color", it)
    }

    (config["font"] as? String)?.let { font ->
        setPropertyString("sub-font", mpvSubtitleFont(font))
    }

    (config["background"] as? String)?.let { background ->
        if (background.isEmpty()) {
            setPropertyString("sub-border-style", "outline-and-shadow")
            setPropertyString("sub-shadow-offset", "1")
            setPropertyString("sub-border-size", "3")
        } else {
            setPropertyString("sub-back-color", background)
            setPropertyString("sub-border-style", "background-box")
            val padding = (config["backgroundPadding"] as? Number)?.toInt() ?: 12
            val finalPadding = if (isDyslexic) padding / 2 else padding
            setPropertyString("sub-shadow-offset", finalPadding.toString())
            setPropertyString("sub-border-size", "0")
        }
    }
}
