#if os(iOS)
import SwiftUI

/// Where the finger is: the picture there, its time and its chapter. A video without
/// preview pictures shows the time alone. Loads are keyed on the tile index, so
/// scrubbing across one tile fetches once.
struct ScrubPreviewView: View {
	private static let pictureWidth: CGFloat = 184

	let provider: TrickplayProvider?
	let positionSec: Double
	var chapterName: String?

	@State private var image: UIImage?

	private static func shown(_ provider: TrickplayProvider?) -> TrickplayProvider? {
		provider?.isAvailable == true ? provider : nil
	}

	static func width(for provider: TrickplayProvider?) -> CGFloat {
		shown(provider) == nil ? 120 : pictureWidth
	}

	var body: some View {
		let provider = Self.shown(provider)
		VStack(spacing: 8) {
			if let provider {
				ZStack {
					PlayerTheme.surface2
					if let image {
						Image(uiImage: image)
							.resizable()
							.aspectRatio(contentMode: .fill)
					}
				}
				.frame(width: Self.pictureWidth, height: Self.pictureWidth / max(provider.aspectRatio, 0.5))
				.clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
				.overlay(
					RoundedRectangle(cornerRadius: 10, style: .continuous)
						.strokeBorder(PlayerTheme.imageEdge, lineWidth: 1)
				)
				.shadow(color: .black.opacity(0.45), radius: 12, y: 4)
			}
			VStack(spacing: 2) {
				Text(formatTime(positionSec))
					.font(.system(.headline).monospacedDigit())
					.foregroundStyle(PlayerTheme.text)
				if let chapterName {
					Text(chapterName)
						.font(PlayerTheme.caption)
						.foregroundStyle(PlayerTheme.textBody)
						.lineLimit(1)
				}
			}
		}
		.frame(width: Self.width(for: provider))
		.accessibilityHidden(true)
		.task(id: provider?.tileIndex(forSeconds: positionSec)) {
			guard let provider else { return }
			image = await provider.thumbnail(forSeconds: positionSec)
		}
	}
}
#endif
