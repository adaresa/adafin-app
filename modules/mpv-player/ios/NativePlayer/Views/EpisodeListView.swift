#if os(iOS)
import SwiftUI

/// What the episodes panel shows; it opens on the episode that is playing.
struct EpisodeListView: View {
	@ObservedObject var viewModel: PlayerViewModel
	let bottomInset: CGFloat

	var body: some View {
		ScrollViewReader { proxy in
			ScrollView {
				LazyVStack(spacing: 0) {
					ForEach(viewModel.episodeList, id: \.itemId) { episode in
						Button {
							viewModel.closePanel()
							viewModel.selectEpisode(episode)
						} label: {
							row(for: episode)
						}
						.buttonStyle(PlayerRowStyle())
						.accessibilityElement(children: .ignore)
						.accessibilityLabel(title(of: episode))
						.accessibilityValue(
							episode.isCurrent ? viewModel.str("nowPlaying", "Now playing") : ""
						)
						.accessibilityAddTraits(episode.isCurrent ? [.isButton, .isSelected] : .isButton)
						.id(episode.itemId)
					}
				}
				.padding(.top, 8)
				.padding(.bottom, bottomInset + 12)
			}
			.onAppear {
				if let current = viewModel.episodeList.first(where: { $0.isCurrent }) {
					proxy.scrollTo(current.itemId, anchor: .center)
				}
			}
		}
	}

	private func row(for episode: EpisodeListItemRecord) -> some View {
		HStack(spacing: 14) {
			ZStack(alignment: .bottomLeading) {
				thumbnail(for: episode)
				if episode.progressPercent > 0 {
					GeometryReader { geometry in
						ZStack(alignment: .leading) {
							Color.white.opacity(0.28)
							viewModel.accent.fill
								.frame(width: geometry.size.width * min(episode.progressPercent, 100) / 100)
						}
						.frame(height: 3)
						.frame(maxHeight: .infinity, alignment: .bottom)
					}
				}
			}
			.frame(width: 124, height: 70)
			.clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
			.overlay(
				RoundedRectangle(cornerRadius: 8, style: .continuous)
					.strokeBorder(PlayerTheme.imageEdge, lineWidth: 1)
			)

			VStack(alignment: .leading, spacing: 4) {
				Text(title(of: episode))
					.font(PlayerTheme.row.weight(episode.isCurrent ? .semibold : .medium))
					.foregroundStyle(PlayerTheme.text)
					.multilineTextAlignment(.leading)
					.lineLimit(2)
				if episode.isCurrent {
					Text(viewModel.str("nowPlaying", "Now playing"))
						.font(PlayerTheme.caption.weight(.medium))
						.foregroundStyle(viewModel.accent.text)
				}
			}
			Spacer(minLength: 0)
		}
		.padding(.horizontal, PlayerTheme.margin)
		.padding(.vertical, 7)
		.contentShape(Rectangle())
	}

	private func title(of episode: EpisodeListItemRecord) -> String {
		if let index = episode.indexNumber {
			return "\(index). \(episode.title)"
		}
		return episode.title
	}

	@ViewBuilder
	private func thumbnail(for episode: EpisodeListItemRecord) -> some View {
		if let imageUrl = episode.imageUrl, let url = URL(string: imageUrl) {
			RemoteImage(url: url, headers: viewModel.imageHeaders) { PlayerTheme.surface2 }
		} else {
			PlayerTheme.surface2
		}
	}
}
#endif
