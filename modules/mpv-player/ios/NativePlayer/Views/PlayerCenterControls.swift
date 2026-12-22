#if os(iOS)
import SwiftUI

struct PlayerCenterControls: View {
	@ObservedObject var viewModel: PlayerViewModel

	static let playSize: CGFloat = 76

	var body: some View {
		HStack(spacing: 36) {
			seekButton(forward: false)
			playButton
			seekButton(forward: true)
		}
	}

	private var playButton: some View {
		Button {
			viewModel.togglePlayPause()
		} label: {
			ZStack {
				Circle().fill(PlayerTheme.disc)
				if viewModel.isBuffering {
					SlowWait { ProgressView().controlSize(.large).tint(PlayerTheme.text) }
				} else {
					Image(systemName: viewModel.isPlaying ? "pause.fill" : "play.fill")
						.font(.system(size: 38, weight: .bold))
						.foregroundStyle(PlayerTheme.text)
						// The triangle's weight sits left of its frame's middle.
						.offset(x: viewModel.isPlaying ? 0 : 3)
				}
			}
			.frame(width: Self.playSize, height: Self.playSize)
			.contentShape(Circle())
		}
		.buttonStyle(PlayerPressStyle())
		.accessibilityLabel(
			viewModel.isPlaying ? viewModel.str("pause", "Pause") : viewModel.str("play", "Play")
		)
	}

	private func seekButton(forward: Bool) -> some View {
		let seconds = forward ? viewModel.seekForwardSec : viewModel.seekBackwardSec
		let count = String(seekCount(seconds) ?? 0)
		return Button {
			if forward { viewModel.seekForward() } else { viewModel.seekBackward() }
		} label: {
			SeekGlyph(prefix: forward ? "goforward" : "gobackward", seconds: seconds, size: 28)
				.foregroundStyle(PlayerTheme.text)
				.frame(width: 60, height: 60)
				.background(PlayerTheme.disc, in: Circle())
				.contentShape(Circle())
		}
		.buttonStyle(PlayerPressStyle())
		.accessibilityElement(children: .ignore)
		.accessibilityAddTraits(.isButton)
		.accessibilityLabel(
			(forward
				? viewModel.str("skipForward", "Skip forward %SECONDS% seconds")
				: viewModel.str("skipBack", "Skip back %SECONDS% seconds"))
				.replacingOccurrences(of: "%SECONDS%", with: count)
		)
	}
}
#endif
