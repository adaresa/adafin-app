#if os(iOS)
import SwiftUI

/// Visible even when the rest of the chrome is hidden.
struct SkipSegmentButton: View {
	@ObservedObject var viewModel: PlayerViewModel
	let segment: MediaSegmentRecord

	var body: some View {
		Button {
			viewModel.skipActiveSegment()
		} label: {
			HStack(spacing: 8) {
				Text(viewModel.skipLabel(for: segment.type))
				Image(systemName: "forward.end.fill").font(.system(size: 12, weight: .bold))
			}
			.font(.system(.subheadline).weight(.semibold))
			.foregroundStyle(PlayerTheme.background)
			.padding(.horizontal, 20)
			.frame(minHeight: 46)
			.background(PlayerTheme.text, in: Capsule())
			.shadow(color: .black.opacity(0.35), radius: 10, y: 3)
		}
		.buttonStyle(PlayerPressStyle())
	}
}
#endif
