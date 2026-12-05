#if os(tvOS)
import SwiftUI

/// Inside the tvOS overscan safe area, which SwiftUI already applied. Every layer that
/// touches a screen edge measures from here: the layers are separate hosts over the
/// same bounds, so a stray literal shows as a misaligned layer.
enum TVChromeMetrics {
	static let insetH: CGFloat = 40
	static let insetV: CGFloat = 24
	/// The skip pill and countdown card show only with the chrome hidden, so sit a bit higher.
	static let floatingBottomInset: CGFloat = insetV + 20
}

/// Scrims, header, controls row and transport bar. The other layers are in TVOverlayLayers.swift.
@available(tvOS 26.0, *)
struct TVChromeLayerView: View {
	@ObservedObject var viewModel: PlayerViewModel
	let focusCoordinator: TVFocusCoordinator
	/// Here because the row unmounts whenever the chrome hides.
	@State private var lastFocusedControl: TVControl?

	var body: some View {
		ZStack {
			// The bar shows alone while a scrub is armed or after a blind jump.
			if viewModel.controlsVisible || viewModel.isScrubbing
				|| viewModel.seekFeedbackVisible {
				scrims
				VStack {
					TVMetadataHeader(viewModel: viewModel)
					Spacer()
					VStack(alignment: .leading, spacing: 16) {
						if viewModel.controlsVisible, !viewModel.isScrubbing {
							TVControlsRow(
								viewModel: viewModel,
								lastFocused: $lastFocusedControl,
								focusCoordinator: focusCoordinator
							)
						}
						TVTransportBar(viewModel: viewModel, time: viewModel.time)
					}
				}
				.padding(.horizontal, TVChromeMetrics.insetH)
				.padding(.vertical, TVChromeMetrics.insetV)
				.transition(.opacity)
			}
		}
		.frame(maxWidth: .infinity, maxHeight: .infinity)
		.animation(.easeInOut(duration: 0.2), value: viewModel.controlsVisible)
		.animation(.easeInOut(duration: 0.2), value: viewModel.isScrubbing)
		.animation(.easeInOut(duration: 0.2), value: viewModel.seekFeedbackVisible)
	}

	/// mpv burns subtitles into the frames, so nothing here dodges them.
	private var scrims: some View {
		VStack(spacing: 0) {
			LinearGradient(
				colors: [Color.black.opacity(0.55), Color.black.opacity(0)],
				startPoint: .top, endPoint: .bottom
			)
			.frame(height: 240)
			Spacer()
			LinearGradient(
				colors: [Color.black.opacity(0), Color.black.opacity(0.55)],
				startPoint: .top, endPoint: .bottom
			)
			.frame(height: 280)
		}
		.ignoresSafeArea()
		.allowsHitTesting(false)
	}
}

@available(tvOS 26.0, *)
private struct TVMetadataHeader: View {
	@ObservedObject var viewModel: PlayerViewModel

	var body: some View {
		HStack {
			VStack(alignment: .leading, spacing: 6) {
				if let title = viewModel.metadata?.title {
					Text(title)
						.font(.title3.weight(.semibold))
						.foregroundStyle(.white)
						.lineLimit(1)
				}
				if let subtitle = viewModel.metadata?.subtitle {
					Text(subtitle)
						.font(.callout)
						.foregroundStyle(.white.opacity(0.7))
						.lineLimit(1)
				}
				if let group = viewModel.syncPlay {
					Text("\(group.groupName) · \(group.connected ? group.status : viewModel.syncStr("reconnecting", "Reconnecting"))")
						.font(.callout).foregroundStyle(.white.opacity(0.7)).lineLimit(1)
				}
			}
			Spacer()
		}
	}
}

/// The bar draws its own focus (the track thickens); every built-in style adds a platter.
@available(tvOS 26.0, *)
private struct TVBareButtonStyle: ButtonStyle {
	func makeBody(configuration: Configuration) -> some View {
		configuration.label
	}
}

/// A focus target while the chrome is up: Left or Right arms a scrub, after which the
/// bar disables itself and the VC recognizers own the remote until the scrub resolves.
@available(tvOS 26.0, *)
private struct TVTransportBar: View {
	@ObservedObject var viewModel: PlayerViewModel
	@ObservedObject var time: PlaybackTimeModel
	@FocusState private var barFocused: Bool

	private static let cardGap: CGFloat = 40

	private static let endsAtFormatter: DateFormatter = {
		let formatter = DateFormatter()
		// 24h, as the JS player.
		formatter.dateFormat = "HH:mm"
		return formatter
	}()

	var body: some View {
		let position =
			viewModel.isScrubbing ? viewModel.scrubPosition : time.displayPosition
		let duration = viewModel.duration
		let remaining = max(0, duration - position)

		VStack(alignment: .leading, spacing: 12) {
			Button {
				// The recognizers own Select while a scrub is armed or the chrome is hidden.
				if viewModel.controlsVisible, !viewModel.isScrubbing {
					viewModel.togglePlayPause()
				}
			} label: {
				HStack(spacing: 20) {
					Image(systemName: glyphName)
						.font(.system(size: 24, weight: .semibold))
						.foregroundStyle(.white)

					progressBar(position: position, duration: duration)
						.frame(height: barHeight)
				}
			}
			.buttonStyle(TVBareButtonStyle())
			.focused($barFocused)
			.onMoveCommand { handleMove($0) }
			// A focused bar mid-scrub would also get the committing Select and pause
			// the video endScrub just resumed.
			.disabled(
				!viewModel.controlsVisible || viewModel.isScrubbing
					|| viewModel.showEpisodeList || viewModel.showStillWatching)
			.onChange(of: barFocused) { focused in
				if focused {
					viewModel.scheduleAutoHide()
				}
			}

			HStack(alignment: .top) {
				VStack(alignment: .leading, spacing: 2) {
					Text(formatTime(position))
					if let chapterName = viewModel.chapterName(at: position) {
						Text(chapterName)
							.font(.system(size: 20))
							.foregroundStyle(.white.opacity(0.55))
							.lineLimit(1)
					}
				}
				Spacer()
				VStack(alignment: .trailing, spacing: 2) {
					Text("-" + formatTime(remaining))
					if duration > 0 {
						Text(endsAtLabel(remaining: remaining))
							.font(.system(size: 20).monospacedDigit())
							.foregroundStyle(.white.opacity(0.55))
					}
				}
			}
			.font(.system(size: 26).monospacedDigit())
			.foregroundStyle(.white.opacity(0.85))
			.padding(.leading, 44)
		}
		.animation(
			.spring(response: 0.25, dampingFraction: 0.9), value: viewModel.isScrubbing)
		.animation(.easeOut(duration: 0.15), value: barFocused)
	}

	private var glyphName: String {
		if viewModel.isScrubbing { return "backward.frame.fill" }
		return viewModel.isPlaying ? "play.fill" : "pause.fill"
	}

	private var barHeight: CGFloat {
		viewModel.isScrubbing || barFocused ? 14 : 10
	}

	private func handleMove(_ direction: MoveCommandDirection) {
		// The recognizers own presses then; swallowing keeps focus pinned without a double nudge.
		guard viewModel.controlsVisible, !viewModel.isScrubbing else { return }
		switch direction {
		case .left:
			armScrub(nudge: -viewModel.seekBackwardSec)
		case .right:
			armScrub(nudge: viewModel.seekForwardSec)
		case .up:
			barFocused = false
		default:
			break
		}
	}

	/// Further presses go to the VC recognizers, live again once isScrubbing flips.
	private func armScrub(nudge delta: Double) {
		guard viewModel.isReadyToSeek, viewModel.duration > 0,
			viewModel.errorMessage == nil
		else { return }
		viewModel.beginScrub()
		viewModel.updateScrub(
			fraction: (viewModel.scrubPosition + delta) / viewModel.duration)
	}

	private func progressBar(position: Double, duration: Double) -> some View {
		GeometryReader { geometry in
			let width = geometry.size.width
			let playedFraction = duration > 0 ? min(max(position / duration, 0), 1) : 0
			let bufferedFraction =
				duration > 0
				? min(max((time.displayPosition + time.cacheSeconds) / duration, 0), 1)
				: 0

			ZStack(alignment: .leading) {
				Color.clear.glassEffect(.regular, in: Capsule())
				Capsule()
					.fill(.white.opacity(0.35))
					.frame(width: width * bufferedFraction)
				Capsule()
					.fill(.white)
					.frame(width: width * playedFraction)

				ForEach(Array(viewModel.chapters.enumerated()), id: \.offset) { _, chapter in
					if chapter.startSec > 0, duration > 0 {
						RoundedRectangle(cornerRadius: 1)
							.fill(.black.opacity(0.55))
							.frame(width: 3, height: geometry.size.height - 2)
							.offset(
								x: width * CGFloat(min(max(chapter.startSec / duration, 0), 1)) - 1.5)
					}
				}
			}
			.overlay(alignment: .topLeading) {
				if viewModel.isScrubbing, let trickplay = viewModel.trickplay,
					trickplay.isAvailable {
					TVTrickplayCard(
						provider: trickplay,
						positionSec: viewModel.scrubPosition
					)
					.offset(
						x: cardOffsetX(trackWidth: width, playedFraction: playedFraction),
						y: -TVTrickplayCard.height - Self.cardGap
					)
				}
			}
		}
	}

	private func cardOffsetX(trackWidth: CGFloat, playedFraction: CGFloat) -> CGFloat {
		let thumbX = trackWidth * playedFraction
		return min(
			max(thumbX - TVTrickplayCard.width / 2, 0),
			max(trackWidth - TVTrickplayCard.width, 0))
	}

	/// A translation without %TIME% gets the time appended. Not speed-adjusted, as in JS.
	private func endsAtLabel(remaining: Double) -> String {
		let time = Self.endsAtFormatter.string(from: Date().addingTimeInterval(remaining))
		let template = viewModel.str("endsAt", "Ends at %TIME%")
		if template.contains("%TIME%") {
			return template.replacingOccurrences(of: "%TIME%", with: time)
		}
		return "\(template) \(time)"
	}
}
#endif
