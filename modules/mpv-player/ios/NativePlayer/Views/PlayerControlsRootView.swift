#if os(iOS)
import Combine
import SwiftUI
import UIKit

/// mpv burns subtitles into the frames (avfoundation-composite-osd), so nothing here dodges them.
struct PlayerControlsRootView: View {
	@ObservedObject var viewModel: PlayerViewModel

	private enum DragAxis { case horizontal, vertical }

	// The axis locks on the first movement for the whole drag, as useGestureDetection.
	@State private var dragAxis: DragAxis?
	@State private var dragOnLeftHalf = false
	@State private var dragStartFraction: Double = 0
	@State private var dragStartLevel: Double = 0
	@State private var bottomBarHeight: CGFloat = 0
	/// Dead until the fingers lift, or the spread or drift would act on a stale baseline.
	@State private var dragSuppressed = false

	/// Points of vertical travel for a full 0→1 swing.
	private let verticalDragRange: CGFloat = 280

	var body: some View {
		GeometryReader { geometry in
			// The top bar adapts by width: late pushes add buttons after load.
			content(size: geometry.size, bottomSafeAreaInset: geometry.safeAreaInsets.bottom)
		}
	}

	private func content(size: CGSize, bottomSafeAreaInset: CGFloat) -> some View {
		ZStack {
			// Behind every control, so drags here only start on empty video.
			tapSurface(size: size)
				.gesture(surfaceDragGesture(size: size))
				.gesture(holdSpeedGesture)

			if viewModel.controlsVisible {
				scrims
				// Above the center controls, so the trickplay bubble covers them.
				topChrome(compact: size.width < 500)
					.transition(.opacity)
					.zIndex(1)
			}

			if viewModel.showSubtitleScaleControl {
				SubtitleScaleOverlay(
					viewModel: viewModel,
					onClose: closeSubtitleScaleControl
				)
				.frame(maxWidth: 360)
				.frame(
					maxHeight: .infinity,
					alignment: viewModel.subtitlesAtTop ? .bottom : .top
				)
				.padding(.vertical, 64)
				.padding(.horizontal, 24)
				.transition(.scale(scale: 0.95).combined(with: .opacity))
				.zIndex(2)
			}

			if viewModel.isBuffering && !viewModel.isScrubbing && viewModel.errorMessage == nil {
				ProgressView()
					.controlSize(.large)
					.tint(.white)
			}

			adaptivePlaybackChrome(bottomSafeAreaInset: bottomSafeAreaInset)

			if viewModel.controlsVisible {
				fullWidthBottomChrome
					.transition(.opacity)
					.zIndex(1)
			}

			// Outside controlsVisible, like the next two, so they show over clean video.
			if viewModel.isHoldSpeedActive {
				VStack {
					HStack(spacing: 5) {
						Text(viewModel.holdSpeedLabel)
							.font(.footnote.weight(.bold).monospacedDigit())
						Image(systemName: "forward.fill")
							.font(.system(size: 11, weight: .semibold))
					}
					.foregroundStyle(.white)
					.padding(.horizontal, 14)
					.padding(.vertical, 8)
					.background(.black.opacity(0.55), in: Capsule())
					Spacer()
				}
				.padding(.top, 24)
				.transition(.opacity)
				.allowsHitTesting(false)
			}

			// id(forward) crossfades sides instead of sliding the pill across.
			if let forward = viewModel.doubleTapSeekForward {
				HStack {
					if forward { Spacer() }
					SeekGlyph(
						prefix: forward ? "goforward" : "gobackward",
						seconds: forward ? viewModel.seekForwardSec : viewModel.seekBackwardSec,
						size: 28
					)
					.foregroundStyle(.white)
					.padding(18)
					.background(.black.opacity(0.55), in: Circle())
					if !forward { Spacer() }
				}
				.id(forward)
				.padding(.horizontal, 48)
				.transition(.opacity)
				.allowsHitTesting(false)
			}

			if viewModel.controlsLocked && viewModel.unlockButtonRevealed {
				VStack {
					Button {
						viewModel.unlockControls()
					} label: {
						HStack(spacing: 6) {
							Image(systemName: "lock.open.fill")
								.font(.system(size: 13, weight: .semibold))
							Text(viewModel.str("unlock", "Unlock"))
								.font(.footnote.weight(.semibold))
						}
						.foregroundStyle(.white)
						.padding(.horizontal, 14)
						.padding(.vertical, 9)
						.background(.black.opacity(0.55), in: Capsule())
					}
					Spacer()
				}
				.padding(.top, 24)
				.transition(.opacity)
			}

			if viewModel.showTechnicalInfo && viewModel.capabilities.technicalInfo {
				VStack {
					HStack {
						TechnicalInfoOverlay(viewModel: viewModel)
						Spacer()
					}
					Spacer()
				}
				.padding(.top, 56)
				.padding(.leading, 24)
			}

			if viewModel.showStillWatching {
				// Shown in lock mode too: it is the only way forward.
				StillWatchingOverlay(viewModel: viewModel)
					.transition(.opacity)
					.zIndex(2)
			}

			if let message = viewModel.errorMessage {
				errorOverlay(message: message)
					.zIndex(3)
			}
		}
		// Simultaneous, so it never steals a button's tap.
		.simultaneousGesture(
			DragGesture(minimumDistance: 0)
				.onChanged { _ in viewModel.touchInteractionOccurred() }
		)
		.animation(.easeInOut(duration: 0.2), value: viewModel.showStillWatching)
		.animation(.easeInOut(duration: 0.2), value: viewModel.activeSegment?.startSec)
		.animation(.easeInOut(duration: 0.2), value: viewModel.countdownRemaining != nil)
		.animation(.easeInOut(duration: 0.2), value: viewModel.volumeSliderRevealed)
		.animation(.easeInOut(duration: 0.2), value: viewModel.brightnessSliderRevealed)
		.animation(.easeInOut(duration: 0.2), value: viewModel.unlockButtonRevealed)
		.animation(.easeInOut(duration: 0.15), value: viewModel.isHoldSpeedActive)
		.animation(.easeInOut(duration: 0.15), value: viewModel.showSubtitleScaleControl)
		.animation(.easeInOut(duration: 0.15), value: viewModel.doubleTapSeekForward)
		.onPreferenceChange(BottomBarHeightPreferenceKey.self) { height in
			bottomBarHeight = height
		}
		.overlayPreferenceValue(PlayerChromeAnchorPreferenceKey.self) { anchors in
			GeometryReader { geometry in
				if viewModel.controlsVisible,
					let scrubberAnchor = anchors.scrubber {
					let scrubberFrame = geometry[scrubberAnchor]
					let chapterMinY = anchors.brightness.map { geometry[$0].maxY }
						?? scrubberFrame.minY
					let chapterHeight = max(scrubberFrame.midY - chapterMinY, 0)
					let chapterMaxX = anchors.chapterObstructions
						.map { geometry[$0].minX }
						.min() ?? scrubberFrame.maxX
					let chapterWidth = max(chapterMaxX - scrubberFrame.minX, 0)
					if chapterWidth > 0, chapterHeight > 0 {
						CurrentChapterLabel(viewModel: viewModel, time: viewModel.time)
							.frame(
								width: chapterWidth,
								height: chapterHeight,
								alignment: .leading
							)
							.clipped()
							.position(
								x: scrubberFrame.minX + chapterWidth / 2,
								y: chapterMinY + chapterHeight / 2
							)
							.allowsHitTesting(false)
					}
				}
			}
		}
		.animation(.easeInOut(duration: 0.2), value: viewModel.controlsVisible)
		// A touch the system cancels (a call, Control Centre) never reaches onEnded,
		// so undo the hold and the drag here.
		.onReceive(
			NotificationCenter.default.publisher(
				for: UIApplication.willResignActiveNotification
			)
		) { _ in
			viewModel.endHoldSpeed()
			if dragAxis == .horizontal { viewModel.cancelScrub() }
			if dragAxis == .vertical {
				if dragOnLeftHalf {
					viewModel.brightnessController.isUserInteracting = false
				} else {
					viewModel.volumeController.isUserInteracting = false
				}
			}
			dragAxis = nil
			dragSuppressed = false
		}
		.sheet(isPresented: $viewModel.showEpisodeList) {
			EpisodeListView(viewModel: viewModel)
		}
		.sheet(isPresented: $viewModel.showSyncPlayQueue) {
			SyncPlayQueueView(viewModel: viewModel)
		}
		.sheet(isPresented: $viewModel.showSubtitleSearch) {
			SubtitleSearchView(viewModel: viewModel)
		}
	}

	// MARK: - Surface gestures

	/// A double tap makes the single tap wait out its window, so it is attached only
	/// when enabled and never in lock mode.
	@ViewBuilder
	private func tapSurface(size: CGSize) -> some View {
		let surface = Color.clear.contentShape(Rectangle())
		if viewModel.doubleTapToSeekEnabled && !viewModel.controlsLocked
			&& !viewModel.showSubtitleScaleControl {
			surface.gesture(
				SpatialTapGesture(count: 2)
					.onEnded { value in
						viewModel.doubleTapSeek(forward: value.location.x >= size.width / 2)
					}
					.exclusively(
						before: TapGesture().onEnded { handleSurfaceTap() }
					)
			)
		} else {
			surface.onTapGesture { handleSurfaceTap() }
		}
	}

	private func handleSurfaceTap() {
		viewModel.toggleControls()
	}

	/// A long press ends when its duration elapses, so a zero-distance drag keeps it
	/// alive until the finger lifts. beginHoldSpeed guards re-entry.
	private var holdSpeedGesture: some Gesture {
		LongPressGesture(minimumDuration: 0.5)
			.sequenced(before: DragGesture(minimumDistance: 0))
			.onChanged { value in
				if case .second = value {
					viewModel.beginHoldSpeed()
				}
			}
			.onEnded { _ in
				viewModel.endHoldSpeed()
			}
	}

	/// Horizontal scrubs through the scrubber's path; vertical is brightness on the left
	/// half, volume on the right.
	private func surfaceDragGesture(size: CGSize) -> some Gesture {
		DragGesture(minimumDistance: 12)
			.onChanged { value in
				guard !viewModel.controlsLocked,
					!viewModel.showStillWatching,
					viewModel.errorMessage == nil
				else { return }

				// iOS briefly delivers a system edge swipe before taking it over.
				if surfaceDragStartsAtScreenEdge(
					startY: value.startLocation.y, surfaceHeight: size.height
				) {
					return
				}

				// A pinch or a hold owns this touch sequence.
				if viewModel.isPinching || viewModel.isHoldSpeedActive || dragSuppressed {
					if !dragSuppressed {
						dragSuppressed = true
						if dragAxis == .vertical {
							if dragOnLeftHalf {
								viewModel.brightnessController.isUserInteracting = false
							} else {
								viewModel.volumeController.isUserInteracting = false
							}
						}
						dragAxis = nil
					}
					return
				}

				if dragAxis == nil {
					let horizontal = abs(value.translation.width) >= abs(value.translation.height)
					let onLeftHalf = value.startLocation.x < size.width / 2
					let allowed = horizontal
						? viewModel.horizontalSwipeSeekEnabled
						: (onLeftHalf ? viewModel.brightnessSwipeEnabled : viewModel.volumeSwipeEnabled)
					// Off: nothing until the finger lifts, never another axis mid-drag.
					if !allowed {
						dragSuppressed = true
						return
					}
					if horizontal {
						dragAxis = .horizontal
						if viewModel.duration > 0 {
							viewModel.showControls()
							viewModel.beginScrub()
							dragStartFraction = viewModel.scrubPosition / viewModel.duration
						}
					} else {
						dragAxis = .vertical
						dragOnLeftHalf = onLeftHalf
						if dragOnLeftHalf {
							// First: starting the interaction reads the screen's brightness.
							viewModel.brightnessController.isUserInteracting = viewModel.capabilities.brightness
							dragStartLevel = viewModel.brightnessController.brightness
						} else {
							dragStartLevel = viewModel.volumeController.volume
							viewModel.volumeController.isUserInteracting = true
						}
					}
				}

				switch dragAxis {
				case .horizontal:
					guard viewModel.isScrubbing, size.width > 0 else { return }
					viewModel.updateScrub(
						fraction: dragStartFraction + value.translation.width / size.width
					)
				case .vertical:
					let level = dragStartLevel - value.translation.height / verticalDragRange
					if dragOnLeftHalf {
						if viewModel.capabilities.brightness {
							viewModel.brightnessController.setBrightness(level)
							viewModel.revealBrightnessSliderTransiently()
						}
					} else {
						viewModel.volumeController.setVolume(level)
						viewModel.revealVolumeSliderTransiently()
					}
				case nil:
					break
				}
			}
			.onEnded { _ in
				dragSuppressed = false
				if dragAxis == .horizontal, viewModel.isScrubbing {
					viewModel.endScrub()
				}
				if dragAxis == .vertical {
					if dragOnLeftHalf {
						viewModel.brightnessController.isUserInteracting = false
					} else {
						viewModel.volumeController.isUserInteracting = false
					}
				}
				dragAxis = nil
			}
	}

	private var scrims: some View {
		VStack(spacing: 0) {
			LinearGradient(
				colors: [Color.black.opacity(0.6), Color.black.opacity(0)],
				startPoint: .top, endPoint: .bottom
			)
			.frame(height: 140)
			Spacer()
			LinearGradient(
				colors: [Color.black.opacity(0), Color.black.opacity(0.6)],
				startPoint: .top, endPoint: .bottom
			)
			.frame(height: 160)
		}
		.ignoresSafeArea()
		.allowsHitTesting(false)
	}

	private func closeSubtitleScaleControl() {
		viewModel.showSubtitleScaleControl = false
		viewModel.scheduleAutoHide()
	}

	private func topChrome(compact: Bool) -> some View {
		VStack(spacing: 0) {
			PlayerTopBar(viewModel: viewModel, compact: compact)
			Spacer()
		}
		.padding(.horizontal, 24)
		.padding(.vertical, 8)
	}

	private var brightnessSliderVisible: Bool {
		viewModel.showBrightnessSlider && viewModel.capabilities.brightness
			&& (viewModel.controlsVisible || viewModel.brightnessSliderRevealed)
	}

	private var volumeSliderVisible: Bool {
		viewModel.showVolumeSlider
			&& (viewModel.controlsVisible || viewModel.volumeSliderRevealed)
	}

	private func adaptivePlaybackChrome(bottomSafeAreaInset: CGFloat) -> some View {
		HStack {
			if brightnessSliderVisible {
				BrightnessSliderView(
					viewModel: viewModel,
					controller: viewModel.brightnessController
				)
				.anchorPreference(
					key: PlayerChromeAnchorPreferenceKey.self,
					value: .bounds
				) { anchor in
					PlayerChromeAnchors(brightness: anchor)
				}
				.transition(.opacity)
			} else if viewModel.controlsVisible && volumeSliderVisible {
				VolumeSliderView(
					viewModel: viewModel,
					controller: viewModel.volumeController
				)
				.hidden()
				.allowsHitTesting(false)
				.accessibilityHidden(true)
			}

			ZStack {
				if viewModel.controlsVisible {
					PlayerCenterControls(viewModel: viewModel, time: viewModel.time)
						.transition(.opacity)
				}
				bottomChrome(bottomSafeAreaInset: bottomSafeAreaInset)
					.zIndex(1)
			}
			.frame(maxWidth: .infinity, maxHeight: .infinity)

			if volumeSliderVisible {
				VolumeSliderView(
					viewModel: viewModel,
					controller: viewModel.volumeController
				)
				.transition(.opacity)
			} else if viewModel.controlsVisible && brightnessSliderVisible {
				BrightnessSliderView(
					viewModel: viewModel,
					controller: viewModel.brightnessController
				)
				.hidden()
				.allowsHitTesting(false)
				.accessibilityHidden(true)
			}
		}
		.padding(.horizontal)
	}

	private func bottomChrome(bottomSafeAreaInset: CGFloat) -> some View {
		let hiddenControlsBottomPadding: CGFloat? =
			bottomSafeAreaInset > 0 ? bottomSafeAreaInset : nil

		return VStack {
			Spacer()
			HStack(alignment: .bottom) {
				if let notice = viewModel.skippedSegmentNotice {
					Text(notice)
						.font(.subheadline.weight(.medium))
						.foregroundStyle(.white)
						.padding(.horizontal, 16)
						.padding(.vertical, 10)
						.background(.ultraThinMaterial, in: Capsule())
						.overlay(Capsule().stroke(.white.opacity(0.2), lineWidth: 1))
						.anchorPreference(
							key: PlayerChromeAnchorPreferenceKey.self,
							value: .bounds
						) { anchor in
							PlayerChromeAnchors(chapterObstructions: [anchor])
						}
						.transition(.opacity)
				}
				Spacer()
				if !viewModel.controlsLocked {
					if let countdown = viewModel.countdownRemaining, let next = viewModel.nextEpisode {
						NextEpisodeCountdownView(
							viewModel: viewModel, next: next, remaining: countdown
						)
						.anchorPreference(
							key: PlayerChromeAnchorPreferenceKey.self,
							value: .bounds
						) { anchor in
							PlayerChromeAnchors(chapterObstructions: [anchor])
						}
					} else if let segment = viewModel.activeSegment, segment.skipMode != "auto" {
						SkipSegmentButton(viewModel: viewModel, segment: segment)
							.anchorPreference(
								key: PlayerChromeAnchorPreferenceKey.self,
								value: .bounds
							) { anchor in
								PlayerChromeAnchors(chapterObstructions: [anchor])
							}
					}
				}
			}
		}
		.padding(
			.bottom,
			viewModel.controlsVisible ? bottomBarHeight : hiddenControlsBottomPadding
		)
	}

	private var fullWidthBottomChrome: some View {
		VStack {
			Spacer()
			PlayerBottomBar(viewModel: viewModel, time: viewModel.time)
				.background {
					GeometryReader { geometry in
						Color.clear.preference(
							key: BottomBarHeightPreferenceKey.self,
							value: geometry.size.height
						)
					}
				}
		}
		.padding(.horizontal)
	}

	private func errorOverlay(message: String) -> some View {
		VStack(spacing: 16) {
			Image(systemName: "exclamationmark.triangle.fill")
				.font(.system(size: 40))
				.foregroundStyle(.yellow)
			Text(viewModel.str("playbackError", "Playback error"))
				.font(.headline)
				.foregroundStyle(.white)
			Text(message)
				.font(.footnote)
				.foregroundStyle(.white.opacity(0.8))
				.multilineTextAlignment(.center)
				.lineLimit(4)
			Button {
				viewModel.dismissError()
			} label: {
				Text(viewModel.str("close", "Close"))
					.font(.headline)
					.padding(.horizontal, 28)
					.padding(.vertical, 10)
					.background(.white.opacity(0.2), in: Capsule())
					.foregroundStyle(.white)
			}
		}
		.padding(32)
		.frame(maxWidth: 420)
		.background(.black.opacity(0.85), in: RoundedRectangle(cornerRadius: 20))
	}
}

private struct BottomBarHeightPreferenceKey: PreferenceKey {
	static var defaultValue: CGFloat = 0

	static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) {
		value = max(value, nextValue())
	}
}

private struct PlayerChromeAnchors {
	var brightness: Anchor<CGRect>?
	var scrubber: Anchor<CGRect>?
	var chapterObstructions: [Anchor<CGRect>]

	init(
		brightness: Anchor<CGRect>? = nil,
		scrubber: Anchor<CGRect>? = nil,
		chapterObstructions: [Anchor<CGRect>] = []
	) {
		self.brightness = brightness
		self.scrubber = scrubber
		self.chapterObstructions = chapterObstructions
	}
}

private struct PlayerChromeAnchorPreferenceKey: PreferenceKey {
	static var defaultValue = PlayerChromeAnchors()

	static func reduce(value: inout PlayerChromeAnchors, nextValue: () -> PlayerChromeAnchors) {
		let next = nextValue()
		value.brightness = next.brightness ?? value.brightness
		value.scrubber = next.scrubber ?? value.scrubber
		value.chapterObstructions.append(contentsOf: next.chapterObstructions)
	}
}

private struct CurrentChapterLabel: View {
	@ObservedObject var viewModel: PlayerViewModel
	@ObservedObject var time: PlaybackTimeModel

	var body: some View {
		if let chapterName = viewModel.chapterName(at: time.displayPosition) {
			Text(chapterName)
				.font(.caption)
				.foregroundStyle(.white.opacity(0.7))
				.lineLimit(1)
		}
	}
}

private struct SubtitleScaleOverlay: View {
	@ObservedObject var viewModel: PlayerViewModel
	let onClose: () -> Void

	var body: some View {
		Group {
			#if os(iOS)
			if #available(iOS 26.0, *) {
				content.glassEffect(.regular, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
			} else {
				materialContent
			}
			#else
			materialContent
			#endif
		}
		.shadow(color: .black.opacity(0.25), radius: 12, y: 4)
	}

	private var content: some View {
		VStack(spacing: 12) {
			HStack {
				Text(viewModel.str("subtitleSize", "Subtitle size"))
					.font(.headline)
				Spacer()
				Text(String(format: "%.1f×", viewModel.subtitleScale))
					.font(.subheadline.monospacedDigit())
					.foregroundStyle(.white.opacity(0.75))
				Button(action: onClose) {
					Image(systemName: "xmark.circle.fill")
						.font(.title3)
						.foregroundStyle(.white.opacity(0.75))
						.frame(width: 32, height: 32)
				}
				.buttonStyle(.plain)
				.accessibilityLabel(viewModel.str("close", "Close"))
			}

			Slider(
				value: Binding(
					get: { viewModel.subtitleScale },
					set: { viewModel.setSubtitleScale($0) }
				),
				in: 0.1 ... 3,
				step: 0.1,
				label: { Text(viewModel.str("subtitleSize", "Subtitle size")) },
				minimumValueLabel: { Text("A").font(.caption2) },
				maximumValueLabel: { Text("A").font(.title3) }
			)
			.tint(.white)
			.disabled(viewModel.subtitleScaleLocked)
			.accessibilityValue(Text(String(format: "%.1f×", viewModel.subtitleScale)))
		}
		.foregroundStyle(.white)
		.padding(16)
	}

	private var materialContent: some View {
		content.background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
	}
}

/// The root overlay places the current chapter from this scrubber's anchor.
struct PlayerBottomBar: View {
	@ObservedObject var viewModel: PlayerViewModel
	@ObservedObject var time: PlaybackTimeModel

	private static let endsAtFormatter: DateFormatter = {
		let formatter = DateFormatter()
		// 24h, as the JS player.
		formatter.dateFormat = "HH:mm"
		return formatter
	}()

	var body: some View {
		let position = viewModel.isScrubbing ? viewModel.scrubPosition : time.displayPosition
		let remaining = max(0, viewModel.duration - position)

		VStack(alignment: .leading, spacing: 6) {
			ScrubberView(viewModel: viewModel, time: time)
				.anchorPreference(
					key: PlayerChromeAnchorPreferenceKey.self,
					value: .bounds
				) { anchor in
					PlayerChromeAnchors(scrubber: anchor)
				}
			HStack(alignment: .top) {
				Text(formatTime(position))
				Spacer()
				VStack(alignment: .trailing, spacing: 1) {
					Text("-" + formatTime(remaining))
					if viewModel.duration > 0 {
						Text(endsAtLabel(remaining: remaining))
							.font(.system(size: 10).monospacedDigit())
							.foregroundStyle(.white.opacity(0.55))
					}
					if viewModel.sleepTimerMinutes != nil, let end = viewModel.sleepTimerEndDate {
						// Its own tick: the display-link clock stops while paused.
						TimelineView(.periodic(from: .now, by: 1)) { context in
							HStack(spacing: 3) {
								Image(systemName: "moon.zzz.fill")
									.font(.system(size: 9))
								Text(formatTime(max(0, end.timeIntervalSince(context.date))))
									.font(.system(size: 10).monospacedDigit())
							}
							.foregroundStyle(.white.opacity(0.55))
						}
					}
				}
			}
			.font(.footnote.monospacedDigit())
			.foregroundStyle(.white.opacity(0.85))
		}
		.padding(.bottom, 8)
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
