#if os(tvOS)
import SwiftUI

/// The shelf card with a trickplay frame in it. Loads are keyed on the tile index,
/// so scrubbing across one tile fetches once.
@available(tvOS 26.0, *)
struct TVTrickplayCard: View {
	static let width = TVPoster.width
	static let height = TVPoster.height
	/// Rounder than TVPoster's on purpose: it floats alone over the picture.
	private static let cornerRadius: CGFloat = 18

	let provider: TrickplayProvider
	let positionSec: Double

	@State private var image: UIImage?

	var body: some View {
		ZStack(alignment: .bottomLeading) {
			Color.black.opacity(0.6)

			if let image {
				Image(uiImage: image)
					.resizable()
					.aspectRatio(contentMode: .fill)
			}

			TVPosterScrim()

			Text(formatTime(positionSec))
				.font(.system(size: 20, weight: .medium).monospacedDigit())
				.foregroundStyle(.white)
				.padding(.horizontal, TVPoster.textInsetH)
				.padding(.bottom, TVPoster.textInsetV)
		}
		.frame(width: Self.width, height: Self.height)
		.clipShape(RoundedRectangle(cornerRadius: Self.cornerRadius))
		.task(id: provider.tileIndex(forSeconds: positionSec)) {
			// Keep the last frame on a failed or cancelled fetch, or fast scrubs flicker.
			if let next = await provider.thumbnail(forSeconds: positionSec) {
				image = next
			}
		}
	}
}
#endif
