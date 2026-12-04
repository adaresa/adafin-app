package expo.modules.herocarousel

import org.json.JSONArray
import org.json.JSONObject

/** The `payload` prop's values, the same JSON iOS parses. */
data class HeroItem(
  val id: String,
  val title: String,
  val subtitle: String?,
  val overview: String,
  val label: String?,
  /** An SF Symbol name; mapped to a Material icon in `HeroCarouselContent`. */
  val labelIcon: String?,
  val backdropUrl: String?,
  val logoUrl: String?,
  val posterUrl: String?,
  val badges: List<String>,
  val communityRating: Double?,
  /** 0..1. */
  val progress: Float?
)

/** Labels arrive localized. */
data class HeroFilterOption(
  val key: String,
  val label: String,
  val enabled: Boolean,
  /** A red one-way action, not a toggle. */
  val destructive: Boolean
)

/** Without a title, a plain divider. */
data class HeroFilterSection(
  val key: String,
  val title: String?,
  val options: List<HeroFilterOption>
)

data class HeroPayload(
  val items: List<HeroItem> = emptyList(),
  val imageHeaders: Map<String, String> = emptyMap(),
  val filterSections: List<HeroFilterSection> = emptyList(),
  val filterLabel: String = "",
  /** Largest font scale the cards follow; null, the system's. */
  val maxFontScale: Float? = null
) {
  companion object {
    val EMPTY = HeroPayload()

    /** Null when unreadable, so the view keeps what it has. */
    fun parse(json: String): HeroPayload? {
      return try {
        val root = JSONObject(json)
        HeroPayload(
          items = root.optJSONArray("items").mapObjects { it.toHeroItem() }.filterNotNull(),
          imageHeaders = root.optJSONObject("imageHeaders").toStringMap(),
          filterSections = root.optJSONArray("filterSections")
            .mapObjects { it.toFilterSection() }
            .filterNotNull(),
          filterLabel = root.stringOrNull("filterLabel").orEmpty(),
          // A cap of zero or less would draw the text at no size at all.
          maxFontScale = root.doubleOrNull("maxFontScale")?.toFloat()?.takeIf { it > 0f }
        )
      } catch (_: Exception) {
        null
      }
    }
  }
}

private fun JSONObject.toHeroItem(): HeroItem? {
  val id = stringOrNull("id") ?: return null
  return HeroItem(
    id = id,
    title = stringOrNull("title").orEmpty(),
    subtitle = stringOrNull("subtitle"),
    overview = stringOrNull("overview").orEmpty(),
    label = stringOrNull("label"),
    labelIcon = stringOrNull("labelIcon"),
    backdropUrl = stringOrNull("backdropUrl"),
    logoUrl = stringOrNull("logoUrl"),
    posterUrl = stringOrNull("posterUrl"),
    badges = optJSONArray("badges").mapStrings(),
    communityRating = doubleOrNull("communityRating"),
    progress = doubleOrNull("progress")?.toFloat()?.coerceIn(0f, 1f)
  )
}

private fun JSONObject.toFilterSection(): HeroFilterSection? {
  val key = stringOrNull("key") ?: return null
  return HeroFilterSection(
    key = key,
    title = stringOrNull("title"),
    options = optJSONArray("options").mapObjects { it.toFilterOption() }.filterNotNull()
  )
}

private fun JSONObject.toFilterOption(): HeroFilterOption? {
  val key = stringOrNull("key") ?: return null
  return HeroFilterOption(
    key = key,
    label = stringOrNull("label").orEmpty(),
    enabled = optBoolean("enabled", false),
    destructive = optBoolean("destructive", false)
  )
}

// `optString` turns a JSON null into the string "null".
private fun JSONObject.stringOrNull(key: String): String? =
  if (isNull(key)) null else optString(key).takeIf { it.isNotEmpty() }

private fun JSONObject.doubleOrNull(key: String): Double? =
  if (isNull(key)) null else optDouble(key).takeIf { !it.isNaN() }

private fun <T> JSONArray?.mapObjects(transform: (JSONObject) -> T?): List<T?> {
  val array = this ?: return emptyList()
  return (0 until array.length()).mapNotNull { index ->
    array.optJSONObject(index)?.let(transform)
  }
}

private fun JSONArray?.mapStrings(): List<String> {
  val array = this ?: return emptyList()
  return (0 until array.length()).mapNotNull { index ->
    if (array.isNull(index)) null else array.optString(index).takeIf { it.isNotEmpty() }
  }
}

private fun JSONObject?.toStringMap(): Map<String, String> {
  val json = this ?: return emptyMap()
  val result = mutableMapOf<String, String>()
  val keys = json.keys()
  while (keys.hasNext()) {
    val key = keys.next()
    if (json.isNull(key)) continue
    result[key] = json.optString(key)
  }
  return result
}
