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
			.foregroundStyle(PlayerTheme.text)
			.padding(.horizontal, 20)
			.frame(minHeight: 46)
			.background(PlayerTheme.sheet.opacity(0.85), in: Capsule())
			.overlay(Capsule().strokeBorder(PlayerTheme.text.opacity(0.4), lineWidth: 1))
		}
		.buttonStyle(PlayerPressStyle())
	}
}
#endif
