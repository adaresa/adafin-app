#if os(iOS)
import SwiftUI

/// Loads are keyed on the tile index, so scrubbing across one tile fetches once.
struct TrickplayBubbleView: View {
	static let height: CGFloat = 84

	let provider: TrickplayProvider
	let positionSec: Double
	var chapterName: String?

	@State private var image: UIImage?

	var body: some View {
		VStack(spacing: 4) {
			ZStack {
				RoundedRectangle(cornerRadius: 8)
					.fill(.black.opacity(0.8))
				if let image {
					Image(uiImage: image)
						.resizable()
						.aspectRatio(contentMode: .fill)
						.clipShape(RoundedRectangle(cornerRadius: 8))
				}
			}
			.frame(width: Self.height * provider.aspectRatio, height: Self.height)
			.overlay(
				RoundedRectangle(cornerRadius: 8)
					.stroke(.white.opacity(0.3), lineWidth: 1)
			)

			if let chapterName {
				Text(chapterName)
					.font(.caption2)
					.foregroundStyle(.white.opacity(0.9))
					.lineLimit(1)
					.frame(maxWidth: Self.height * provider.aspectRatio)
			}

			Text(formatTime(positionSec))
				.font(.caption.monospacedDigit())
				.foregroundStyle(.white)
				.padding(.horizontal, 6)
				.padding(.vertical, 2)
				.background(.black.opacity(0.6), in: Capsule())
		}
		.task(id: provider.tileIndex(forSeconds: positionSec)) {
			image = await provider.thumbnail(forSeconds: positionSec)
		}
	}
}
#endif
