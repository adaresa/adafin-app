#if os(iOS) || os(tvOS)
import SwiftUI

/// SF Symbols numbers only some intervals (numberedSeekSymbol); others get the plain
/// arrow with the number drawn in, matched to Apple's glyphs.
struct SeekGlyph: View {
	/// "gobackward" or "goforward".
	let prefix: String
	let seconds: Double
	let size: CGFloat
	var weight: Font.Weight = .semibold

	/// Of the glyph size, measured against gobackward.30 and goforward.30.
	private static let digitScale: CGFloat = 0.51

	/// Below the circle's centre, so they share Apple's top and baseline. tvOS draws at
	/// 22 pt, where the iOS share touches the arrowhead.
	#if os(tvOS)
	private static let digitDrop: CGFloat = 0.12
	#else
	private static let digitDrop: CGFloat = 0.057
	#endif

	var body: some View {
		if let symbol = numberedSeekSymbol(prefix: prefix, seconds: seconds) {
			Image(systemName: symbol)
				.font(.system(size: size, weight: weight))
		} else {
			Image(systemName: prefix)
				.font(.system(size: size, weight: weight))
				.overlay {
					if let count = seekCount(seconds) {
						Text("\(count)")
							.font(.system(size: size * Self.digitScale, weight: weight).monospacedDigit())
							.minimumScaleFactor(0.5)
							.lineLimit(1)
							.frame(width: size * 0.66)
							.offset(y: size * Self.digitDrop)
							.accessibilityHidden(true)
					}
				}
				// The arrow's own label, then the count, as Apple's numbered glyphs.
				.accessibilityValue(seekCount(seconds).map(String.init) ?? "")
		}
	}
}
#endif
