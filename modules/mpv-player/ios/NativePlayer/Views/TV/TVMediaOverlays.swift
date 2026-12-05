#if os(tvOS)
import SwiftUI

/// Shared by the episode shelf cards and the trickplay preview, which are the same object.
enum TVPoster {
	static let width: CGFloat = 300
	static let height: CGFloat = 168
	static let cornerRadius: CGFloat = 12
	static let scrimHeight: CGFloat = 110
	static let textInsetH: CGFloat = 14
	static let textInsetV: CGFloat = 12
}

/// The black underlay carries the contrast the material cannot over a bright frame.
/// Goes over the artwork, under the text; aligns itself to the bottom.
@available(tvOS 26.0, *)
struct TVPosterScrim: View {
	var body: some View {
		ZStack {
			LinearGradient(
				colors: [.black.opacity(0), .black.opacity(0.55)],
				startPoint: .top, endPoint: .bottom
			)
			Rectangle()
				.fill(.ultraThinMaterial)
				.mask(
					LinearGradient(
						stops: [
							.init(color: .clear, location: 0),
							.init(color: .black.opacity(0.65), location: 0.5),
							.init(color: .black, location: 1),
						],
						startPoint: .top, endPoint: .bottom
					)
				)
		}
		.frame(height: TVPoster.scrimHeight)
		.frame(maxHeight: .infinity, alignment: .bottom)
	}
}

/// Not focusable, shown only with the chrome hidden: Select skips through the VC recognizers.
@available(tvOS 26.0, *)
struct TVSkipPill: View {
	@ObservedObject var viewModel: PlayerViewModel
	let segment: MediaSegmentRecord

	var body: some View {
		Text(viewModel.skipLabel(for: segment.type))
		.font(.callout.weight(.semibold))
		.foregroundStyle(.white)
		.padding(.horizontal, 28)
		.padding(.vertical, 14)
		.glassEffect(.regular, in: Capsule())
	}
}

/// Select plays now, Menu cancels (VC recognizers); pausing freezes the countdown.
@available(tvOS 26.0, *)
struct TVCountdownCard: View {
	@ObservedObject var viewModel: PlayerViewModel
	let next: NextEpisodeRecord
	let remaining: Double

	var body: some View {
		HStack(spacing: 18) {
			if let imageUrl = next.imageUrl, let url = URL(string: imageUrl) {
				RemoteImage(url: url, headers: viewModel.imageHeaders) {
					Color.black.opacity(0.4)
				}
				.frame(width: 168, height: 94)
				.clipShape(RoundedRectangle(cornerRadius: 10))
			}
			VStack(alignment: .leading, spacing: 6) {
				Text("\(viewModel.str("nextEpisode", "Next episode")) · \(Int(remaining))s")
					.font(.caption)
					.foregroundStyle(.white.opacity(0.7))
				Text(next.title)
					.font(.callout.weight(.semibold))
					.foregroundStyle(.white)
					.lineLimit(1)
				if let subtitle = next.subtitle {
					Text(subtitle)
						.font(.caption)
						.foregroundStyle(.white.opacity(0.7))
						.lineLimit(1)
				}
			}
		}
		.padding(18)
		.frame(maxWidth: 620, alignment: .leading)
		.glassEffect(.regular, in: RoundedRectangle(cornerRadius: 18))
	}
}

/// Continue owns default focus, so one Select continues playback.
@available(tvOS 26.0, *)
struct TVStillWatchingCard: View {
	private enum Choice: Hashable { case continueWatching, goBack }

	@ObservedObject var viewModel: PlayerViewModel
	let focusCoordinator: TVFocusCoordinator
	@FocusState private var focusedButton: Choice?

	var body: some View {
		VStack(spacing: 28) {
			Text(viewModel.str("stillWatching", "Are you still watching?"))
				.font(.title3.weight(.semibold))
				.foregroundStyle(.white)
			HStack(spacing: 20) {
				Button(viewModel.str("continueWatching", "Continue watching")) {
					viewModel.continueWatchingTapped()
				}
				.focused($focusedButton, equals: .continueWatching)
				Button(viewModel.str("goBack", "Go back")) {
					viewModel.stillWatchingCloseTapped()
				}
				.focused($focusedButton, equals: .goBack)
			}
		}
		.padding(48)
		.glassEffect(.regular, in: RoundedRectangle(cornerRadius: 24))
		.defaultFocus($focusedButton, .continueWatching, priority: .userInitiated)
		.focusSection()
		.tvFocusZone(
			.stillWatching, coordinator: focusCoordinator, focus: $focusedButton,
			target: { Choice.continueWatching })
	}
}

/// Opens focused on the playing episode, not episode 1.
@available(tvOS 26.0, *)
struct TVEpisodeShelf: View {
	@ObservedObject var viewModel: PlayerViewModel
	let focusCoordinator: TVFocusCoordinator
	@FocusState private var focusedEpisode: Int?
	/// See tvFocusZone; the target here is rarely the left-most card.
	@State private var focusGate: Int?

	private var defaultFocusIndex: Int {
		viewModel.episodeList.firstIndex { $0.isCurrent } ?? 0
	}

	var body: some View {
		VStack(alignment: .leading, spacing: 16) {
			Text(viewModel.str("episodes", "Episodes"))
				.font(.title3.weight(.semibold))
				.foregroundStyle(.white)
				.padding(.horizontal, TVChromeMetrics.insetH)
			ScrollView(.horizontal, showsIndicators: false) {
				HStack(spacing: 28) {
					ForEach(Array(viewModel.episodeList.enumerated()), id: \.offset) {
						index, episode in
						episodeCard(episode, index: index)
					}
				}
				.padding(.horizontal, TVChromeMetrics.insetH)
				.padding(.vertical, 30)
			}
		}
		// focusSection after defaultFocus, see TVControlsRow.
		.defaultFocus($focusedEpisode, defaultFocusIndex, priority: .userInitiated)
		.focusSection()
		.padding(.vertical, 30)
		.frame(maxWidth: .infinity, alignment: .leading)
		.background(
			LinearGradient(
				stops: [
					.init(color: .black.opacity(0), location: 0),
					.init(color: .black.opacity(0.75), location: 0.35),
					.init(color: .black.opacity(0.95), location: 1),
				],
				startPoint: .top, endPoint: .bottom
			)
			// Every edge: .bottom alone leaves gaps at the sides.
			.ignoresSafeArea()
		)
		.onExitCommand { viewModel.showEpisodeList = false }
		// `.defaultFocus` is ignored in a ScrollView (FB706321); tvFocusZone names the index.
		.onChange(of: focusedEpisode) { newValue in
			// Focus landed: let the other cards back in so the shelf scrolls.
			if newValue != nil { focusGate = nil }
		}
		.tvFocusZone(
			.shelf, coordinator: focusCoordinator, focus: $focusedEpisode,
			gate: $focusGate, target: { defaultFocusIndex })
	}

	/// Title and progress overlay the artwork, so `.card`'s focus float wraps the whole card.
	private func episodeCard(_ episode: EpisodeListItemRecord, index: Int) -> some View {
		Button {
			viewModel.selectEpisode(episode)
		} label: {
			ZStack(alignment: .bottomLeading) {
				if let imageUrl = episode.imageUrl, let url = URL(string: imageUrl) {
					RemoteImage(url: url, headers: viewModel.imageHeaders) {
						Color.white.opacity(0.1)
					}
				} else {
					Color.white.opacity(0.1)
				}
				TVPosterScrim()
				VStack(alignment: .leading, spacing: 8) {
					Text(
						episode.indexNumber.map { "\($0). \(episode.title)" } ?? episode.title
					)
					.font(.system(size: 20, weight: .medium))
					.foregroundStyle(.white)
					.lineLimit(1)
					if episode.progressPercent > 0 {
						GeometryReader { geometry in
							Capsule().fill(.white.opacity(0.3))
								.overlay(alignment: .leading) {
									Capsule().fill(.white)
										.frame(
											width: geometry.size.width
												* CGFloat(min(max(episode.progressPercent / 100, 0), 1)))
								}
						}
						.frame(height: 4)
					}
				}
				.padding(.horizontal, TVPoster.textInsetH)
				.padding(.bottom, TVPoster.textInsetV)
			}
			.frame(width: TVPoster.width, height: TVPoster.height)
			.overlay(alignment: .topLeading) {
				// As TVPosterCard.tsx's badge; inside the clip so it rounds with the card.
				if episode.isCurrent {
					HStack(spacing: 6) {
						Image(systemName: "play.fill")
							.font(.system(size: 13, weight: .bold))
						Text(viewModel.str("nowPlaying", "Now Playing"))
							.font(.system(size: 15, weight: .bold))
					}
					.foregroundStyle(.black)
					.padding(.horizontal, 10)
					.padding(.vertical, 6)
					.background(.white, in: RoundedRectangle(cornerRadius: 8))
					.padding(10)
				}
			}
			.clipShape(RoundedRectangle(cornerRadius: TVPoster.cornerRadius))
		}
		.buttonStyle(.card)
		.focused($focusedEpisode, equals: index)
		.tvFocusGated(focusGate, index)
	}
}
#endif
