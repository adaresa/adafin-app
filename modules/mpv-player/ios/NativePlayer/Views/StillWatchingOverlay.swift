#if os(iOS)
import SwiftUI

/// Modal: the backdrop swallows taps so the chrome cannot toggle beneath it.
struct StillWatchingOverlay: View {
	@ObservedObject var viewModel: PlayerViewModel

	var body: some View {
		PlayerMessage(
			title: viewModel.str("stillWatching", "Are you still watching?"),
			message: nil,
			backdrop: 0.78
		) {
			PlayerMessageButton(
				label: viewModel.str("continueWatching", "Continue watching"), accent: viewModel.accent,
				prominent: true
			) { viewModel.continueWatchingTapped() }
			PlayerMessageButton(
				label: viewModel.str("goBack", "Go back"), accent: viewModel.accent, prominent: false
			) { viewModel.stillWatchingCloseTapped() }
		}
	}
}

/// A question or a failure in the middle of the player.
struct PlayerMessage<Buttons: View>: View {
	let title: String
	let message: String?
	let backdrop: Double
	@ViewBuilder let buttons: () -> Buttons

	var body: some View {
		ZStack {
			PlayerTheme.background.opacity(backdrop)
				.ignoresSafeArea()
				.contentShape(Rectangle())
				.onTapGesture {}
				.accessibilityHidden(true)
			VStack(spacing: 10) {
				Text(title)
					.font(PlayerTheme.largeTitle)
					.foregroundStyle(PlayerTheme.text)
					.multilineTextAlignment(.center)
					.accessibilityAddTraits(.isHeader)
				if let message {
					Text(message)
						.font(PlayerTheme.row)
						.foregroundStyle(PlayerTheme.text2)
						.multilineTextAlignment(.center)
						.lineLimit(5)
				}
				VStack(spacing: 6) { buttons() }
					.frame(maxWidth: 300)
					.padding(.top, 14)
			}
			.frame(maxWidth: 420)
			.padding(.horizontal, 24)
		}
		.accessibilityElement(children: .contain)
		.accessibilityAddTraits(.isModal)
	}
}

struct PlayerMessageButton: View {
	let label: String
	let accent: PlayerAccent
	let prominent: Bool
	let action: () -> Void

	var body: some View {
		Button(action: action) {
			Text(label)
				.font(.system(.body).weight(.semibold))
				.foregroundStyle(prominent ? accent.onFill : PlayerTheme.text)
				.frame(maxWidth: .infinity, minHeight: 50)
				.background(prominent ? accent.fill : .clear, in: Capsule())
				.contentShape(Capsule())
		}
		.buttonStyle(PlayerPressStyle())
	}
}
#endif
