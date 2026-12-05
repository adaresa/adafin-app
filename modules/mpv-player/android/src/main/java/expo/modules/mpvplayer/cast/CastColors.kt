package expo.modules.mpvplayer.cast

/** React Native's CSS colours to ARGB: Color.parseColor rejects `#RGB` and reads eight digits as AARRGGBB. */
object CastColors {
    fun parseCssColor(value: String): Int? {
        val trimmed = value.trim()
        if (trimmed.equals("transparent", ignoreCase = true)) return 0
        if (!trimmed.startsWith("#")) return null
        var hex = trimmed.substring(1)
        if (hex.length == 3) hex = hex.map { "$it$it" }.joinToString("")
        if (hex.length != 6 && hex.length != 8) return null
        val digits = hex.toLongOrNull(16) ?: return null
        return if (hex.length == 8) {
            val rgb = (digits shr 8) and 0xFFFFFF
            val alpha = digits and 0xFF
            ((alpha shl 24) or rgb).toInt()
        } else {
            (0xFF000000L or digits).toInt()
        }
    }
}
