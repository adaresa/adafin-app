package expo.modules.herocarousel

/** The system's font scale, held at the payload's cap (JS sends one for phone-sized windows only). */
internal fun cardFontScale(systemScale: Float, maxFontScale: Float?): Float =
  if (maxFontScale == null) systemScale else systemScale.coerceAtMost(maxFontScale)
