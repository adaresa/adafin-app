import Foundation

/// One function for every pill, so a new segment type cannot be missed in one of them.
/// The fallbacks are the app's English texts (`player.skip_*`), as on Android.
func segmentSkipLabel(for type: String, _ str: (String, String) -> String) -> String {
	switch type {
	case "Outro": return str("skipCredits", "Skip credits")
	case "Recap": return str("skipRecap", "Skip recap")
	case "Commercial": return str("skipCommercial", "Skip commercial")
	case "Preview": return str("skipPreview", "Skip preview")
	default: return str("skipIntro", "Skip intro")
	}
}
