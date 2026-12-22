#if os(iOS)
import SwiftUI

/// Its X stays cancelled until the next stream load.
struct NextEpisodeCountdownView: View {
	@ObservedObject var viewModel: PlayerViewModel
	let next: NextEpisodeRecord
	let remaining: Double

	var body: some View {
		HStack(spacing: 0) {
			Button {
				viewModel.playNextEpisode()
			} label: {
				HStack(spacing: 14) {
					thumbnail
					VStack(alignment: .leading, spacing: 4) {
						Text(eyebrow)
							.font(PlayerTheme.eyebrow)
							.textCase(.uppercase)
							.kerning(0.6)
							.foregroundStyle(PlayerTheme.text2)
							.lineLimit(1)
						Text(next.title)
							.font(PlayerTheme.row.weight(.semibold))
							.foregroundStyle(PlayerTheme.text)
							.multilineTextAlignment(.leading)
							.lineLimit(2)
					}
					.frame(width: 150, alignment: .leading)
				}
				.contentShape(Rectangle())
			}
			.buttonStyle(PlayerPressStyle())
			.accessibilityElement(children: .ignore)
			.accessibilityAddTraits(.isButton)
			.accessibilityLabel("\(viewModel.str("nextEpisode", "Next episode")), \(next.title)")

			PlayerIconButton(
				systemName: "xmark", label: viewModel.str("keepWatching", "Watch the credits"), size: 13
			) {
				viewModel.cancelCountdown()
			}
			.frame(maxHeight: .infinity, alignment: .top)
		}
		.padding(.leading, 10)
		.padding(.vertical, 10)
		.fixedSize()
		.overlay(alignment: .bottomLeading) {
			GeometryReader { geometry in
				viewModel.accent.fill
					.frame(width: geometry.size.width * elapsed, height: 3)
					.frame(maxHeight: .infinity, alignment: .bottom)
					.animation(.linear(duration: 1), value: remaining)
			}
			.allowsHitTesting(false)
		}
		.background(PlayerTheme.sheet)
		.clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
		.overlay(
			RoundedRectangle(cornerRadius: 16, style: .continuous)
				.strokeBorder(PlayerTheme.imageEdge, lineWidth: 1)
		)
		.shadow(color: .black.opacity(0.4), radius: 16, y: 6)
		.dynamicTypeSize(...DynamicTypeSize.xLarge)
	}

	/// JS sends "Series · S1E6": the viewer knows the series, and it pushes the number out.
	private var eyebrow: String {
		[viewModel.str("nextEpisode", "Next episode"), next.subtitle?.components(separatedBy: " · ").last]
			.compactMap { $0 }
			.filter { !$0.isEmpty }
			.joined(separator: " · ")
	}

	/// Fills towards the moment the episode starts.
	private var elapsed: CGFloat {
		guard next.countdownSeconds > 0 else { return 0 }
		return CGFloat(1 - min(max(remaining / next.countdownSeconds, 0), 1))
	}

	private var thumbnail: some View {
		ZStack {
			if let imageUrl = next.imageUrl, let url = URL(string: imageUrl) {
				RemoteImage(url: url, headers: viewModel.imageHeaders) { PlayerTheme.surface2 }
			} else {
				PlayerTheme.surface2
			}
			Image(systemName: "play.fill")
				.font(.system(size: 14, weight: .bold))
				.foregroundStyle(PlayerTheme.text)
				.frame(width: 34, height: 34)
				.background(PlayerTheme.pill, in: Circle())
		}
		.frame(width: 112, height: 63)
		.clipShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
	}
}
#endif
