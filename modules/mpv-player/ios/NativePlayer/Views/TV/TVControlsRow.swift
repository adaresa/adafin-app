#if os(tvOS)
import SwiftUI

/// Stable identifiers for focus memory across chrome hide/show cycles.
enum TVControl: Hashable {
	case previousEpisode, skipBack, previousChapter, playPause
	case nextChapter, skipForward, nextEpisode, skipSegment
	case mute
	case quality, audio, subtitles, speed, episodes, more, chapters, syncPlay
}

/// Menus are native SwiftUI Menus, as in PlayerTopBar.
@available(tvOS 26.0, *)
struct TVControlsRow: View {
	@ObservedObject var viewModel: PlayerViewModel
	/// Owned by the root view, which outlives this row.
	@Binding var lastFocused: TVControl?
	@ObservedObject var focusCoordinator: TVFocusCoordinator
	@FocusState private var focusedControl: TVControl?
	/// See tvFocusZone: every other control is out of the focus graph until focus lands.
	@State private var focusGate: TVControl?

	private var defaultFocusTarget: TVControl {
		guard let lastFocused, isAvailable(lastFocused) else { return .playPause }
		return lastFocused
	}

	// The group's queue can change under a focused button. `.disabled` would move focus
	// to a neighbour, so the button dims and drops the press instead.
	private var canStepPrevious: Bool {
		!viewModel.isSyncPlayActive || viewModel.syncPlay?.hasPrevious == true
	}

	private var canStepNext: Bool {
		!viewModel.isSyncPlayActive || viewModel.syncPlay?.hasNext == true
	}

	private func isAvailable(_ control: TVControl) -> Bool {
		switch control {
		case .previousEpisode, .nextEpisode:
			return viewModel.isSyncPlayActive || viewModel.metadata?.isEpisode == true
		case .previousChapter, .nextChapter, .chapters:
			return !viewModel.chapters.isEmpty
		case .quality:
			return !viewModel.qualityMenu.isEmpty
		case .audio:
			return !viewModel.audioMenu.isEmpty
		case .subtitles:
			return !viewModel.subtitleMenu.isEmpty || viewModel.subtitleSearchEnabled
		case .episodes:
			return !viewModel.isSyncPlayActive && !viewModel.episodeList.isEmpty
		case .syncPlay:
			return viewModel.isSyncPlayActive
		case .skipSegment:
			return viewModel.activeSegment != nil
		case .speed:
			return !viewModel.isSyncPlayActive
		case .mute, .skipBack, .skipForward, .playPause, .more:
			return true
		}
	}

	var body: some View {
		HStack(spacing: 22) {
			if viewModel.isSyncPlayActive || viewModel.metadata?.isEpisode == true {
				iconButton("backward.end.fill") {
					if canStepPrevious { viewModel.playPreviousEpisode() }
				}
					.opacity(canStepPrevious ? 1 : 0.4)
					.focused($focusedControl, equals: .previousEpisode)
					.tvFocusGated(focusGate, TVControl.previousEpisode)
			}
			seekIconButton("gobackward", viewModel.seekBackwardSec) {
				viewModel.seekBackward()
			}
			.focused($focusedControl, equals: .skipBack)
			.tvFocusGated(focusGate, TVControl.skipBack)
			if !viewModel.chapters.isEmpty {
				iconButton("backward.fill") { viewModel.goToPreviousChapter() }
					.focused($focusedControl, equals: .previousChapter)
					.tvFocusGated(focusGate, TVControl.previousChapter)
			}
			iconButton(viewModel.isPlaying ? "pause.fill" : "play.fill") {
				viewModel.togglePlayPause()
			}
			.focused($focusedControl, equals: .playPause)
			.tvFocusGated(focusGate, TVControl.playPause)
			if !viewModel.chapters.isEmpty {
				iconButton("forward.fill") { viewModel.goToNextChapter() }
					.focused($focusedControl, equals: .nextChapter)
					.tvFocusGated(focusGate, TVControl.nextChapter)
			}
			seekIconButton("goforward", viewModel.seekForwardSec) {
				viewModel.seekForward()
			}
			.focused($focusedControl, equals: .skipForward)
			.tvFocusGated(focusGate, TVControl.skipForward)
			if viewModel.isSyncPlayActive || viewModel.metadata?.isEpisode == true {
				iconButton("forward.end.fill") {
					if canStepNext { viewModel.playNextEpisode() }
				}
					.opacity(canStepNext ? 1 : 0.4)
					.focused($focusedControl, equals: .nextEpisode)
					.tvFocusGated(focusGate, TVControl.nextEpisode)
			}
			// The app never sees a TV's volume, so this mutes mpv itself.
			iconButton(viewModel.isMuted ? "speaker.slash.fill" : "speaker.wave.2.fill") {
				viewModel.toggleMute()
			}
			.focused($focusedControl, equals: .mute)
			.tvFocusGated(focusGate, TVControl.mute)
			// TVSkipPill's counterpart while the row owns the remote; the pill shows only
			// with the chrome hidden.
			if let segment = viewModel.activeSegment {
				Button {
					viewModel.skipActiveSegment()
				} label: {
					Text(viewModel.skipLabel(for: segment.type))
					.font(.system(size: 22, weight: .semibold))
					.frame(height: 34)
				}
				.buttonStyle(.glass)
				.focused($focusedControl, equals: .skipSegment)
				.tvFocusGated(focusGate, TVControl.skipSegment)
			}

			Spacer(minLength: 12)

			if viewModel.isSyncPlayActive {
				iconButton("person.2.fill") { viewModel.openSyncPlayQueue() }
					.accessibilityLabel(viewModel.syncStr("queue", "Queue"))
					.accessibilityIdentifier("syncplay-open-queue")
					.focused($focusedControl, equals: .syncPlay)
					.tvFocusGated(focusGate, TVControl.syncPlay)
			}
			if !viewModel.isSyncPlayActive && !viewModel.episodeList.isEmpty {
				iconButton("rectangle.stack.badge.play") {
					viewModel.showEpisodeList = true
				}
				.focused($focusedControl, equals: .episodes)
				.tvFocusGated(focusGate, TVControl.episodes)
			}
			if !viewModel.chapters.isEmpty {
				chaptersMenu
					.focused($focusedControl, equals: .chapters)
					.tvFocusGated(focusGate, TVControl.chapters)
			}
			if !viewModel.qualityMenu.isEmpty {
				qualityMenu
					.focused($focusedControl, equals: .quality)
					.tvFocusGated(focusGate, TVControl.quality)
			}
			if !viewModel.audioMenu.isEmpty {
				audioMenu
					.focused($focusedControl, equals: .audio)
					.tvFocusGated(focusGate, TVControl.audio)
			}
			// With search on, even without tracks: search is then the way to get some.
			if !viewModel.subtitleMenu.isEmpty || viewModel.subtitleSearchEnabled {
				subtitlesMenu
					.focused($focusedControl, equals: .subtitles)
					.tvFocusGated(focusGate, TVControl.subtitles)
			}
			if !viewModel.isSyncPlayActive {
				speedMenu
					.focused($focusedControl, equals: .speed)
					.tvFocusGated(focusGate, TVControl.speed)
			}
			moreMenu
				.focused($focusedControl, equals: .more)
				.tvFocusGated(focusGate, TVControl.more)
		}
		// `.userInitiated`: at the default priority the left-most control wins first.
		// focusSection must come after defaultFocus, or the preference is silently
		// ignored (jellyfin/Swiftfin #2178).
		.defaultFocus($focusedControl, defaultFocusTarget, priority: .userInitiated)
		.focusSection()
		.onChange(of: focusedControl) { newValue in
			if let newValue {
				TVFocusLog.log.info(
					"row focus -> \(String(describing: newValue), privacy: .public)")
				lastFocused = newValue
				// Focus landed; new focusable siblings do not move it.
				focusGate = nil
				viewModel.scheduleAutoHide()
			}
		}
		// `.defaultFocus` holds only when the window appears; this row remounts per summon.
		.tvFocusZone(
			.chrome, coordinator: focusCoordinator, focus: $focusedControl,
			gate: $focusGate, target: { defaultFocusTarget })
	}

	// MARK: - Native menus

	private var qualityMenu: some View {
		Menu {
			ForEach(Array(viewModel.qualityMenu.enumerated()), id: \.offset) { _, item in
				menuRow(label: item.label, selected: item.selected) {
					viewModel.selectQuality(item)
				}
			}
		} label: {
			icon("speedometer")
		}
		.menuOrder(.fixed)
		.buttonStyle(.glass)
		.buttonBorderShape(.circle)
		.simultaneousGesture(TapGesture().onEnded { viewModel.menuInteractionStarted() })
		.accessibilityLabel(viewModel.str("quality", "Quality"))
	}

	private var audioMenu: some View {
		Menu {
			trackMenuItems(viewModel.audioMenu) { viewModel.selectAudio($0) }
			Menu {
				ForEach(PlayerViewModel.syncOffsetPresets, id: \.self) { offset in
					menuRow(
						label: offsetLabel(offset),
						selected: abs(viewModel.audioDelay - offset) < 0.001
					) {
						viewModel.setAudioDelay(offset)
					}
				}
			} label: {
				Text(viewModel.str("audioSync", "Audio sync"))
			}
			Menu {
				ForEach(PlayerViewModel.volumeBoostPresets, id: \.self) { percent in
					menuRow(
						label: "\(percent)%",
						selected: viewModel.volumeBoostPercent == percent
					) {
						viewModel.setVolumeBoost(percent)
					}
				}
			} label: {
				Text(viewModel.str("volumeBoost", "Volume boost"))
			}
			menuRow(
				label: viewModel.str("dialogueBoost", "Dialogue boost"),
				selected: viewModel.dialogueBoostEnabled
			) {
				viewModel.toggleDialogueBoost()
			}
			menuRow(
				label: viewModel.str("monoAudio", "Mono audio"),
				selected: viewModel.monoAudioEnabled
			) {
				viewModel.toggleMonoAudio()
			}
		} label: {
			icon("speaker.wave.2.fill")
		}
		.menuOrder(.fixed)
		.buttonStyle(.glass)
		.buttonBorderShape(.circle)
		.simultaneousGesture(TapGesture().onEnded { viewModel.menuInteractionStarted() })
		.accessibilityLabel(viewModel.str("audio", "Audio"))
	}

	private var subtitlesMenu: some View {
		Menu {
			trackMenuItems(viewModel.subtitleMenu) { viewModel.selectSubtitle($0) }
			Menu {
				ForEach(PlayerViewModel.subtitleScalePresets, id: \.self) { preset in
					menuRow(
						label: "\(Int((preset * 100).rounded()))%",
						selected: abs(viewModel.subtitleScale - preset) < 0.001
					) {
						viewModel.setSubtitleScale(preset)
					}
				}
			} label: {
				Text(viewModel.str("subtitleSize", "Subtitle size"))
			}
			Menu {
				ForEach(PlayerViewModel.syncOffsetPresets, id: \.self) { offset in
					menuRow(
						label: offsetLabel(offset),
						selected: abs(viewModel.subtitleDelay - offset) < 0.001
					) {
						viewModel.setSubtitleDelay(offset)
					}
				}
			} label: {
				Text(viewModel.str("subtitleSync", "Subtitle sync"))
			}
			if viewModel.subtitleSearchEnabled {
				Button {
					// The panel is a focus overlay, so the chrome goes while it shows.
					viewModel.controlsVisible = false
					viewModel.openSubtitleSearch()
				} label: {
					Label(
						viewModel.str("searchSubtitles", "Search subtitles"),
						systemImage: "magnifyingglass")
				}
			}
		} label: {
			icon("captions.bubble.fill")
		}
		.menuOrder(.fixed)
		.buttonStyle(.glass)
		.buttonBorderShape(.circle)
		.simultaneousGesture(TapGesture().onEnded { viewModel.menuInteractionStarted() })
		.accessibilityLabel(viewModel.str("subtitles", "Subtitles"))
	}

	private var speedMenu: some View {
		Menu {
			ForEach([0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0], id: \.self) { option in
				menuRow(
					label: option == 1.0 ? "1×" : String(format: "%g×", option),
					selected: abs(viewModel.speed - option) < 0.001
				) {
					viewModel.setSpeed(option)
				}
			}
		} label: {
			icon("timer")
		}
		.menuOrder(.fixed)
		.buttonStyle(.glass)
		.buttonBorderShape(.circle)
		.simultaneousGesture(TapGesture().onEnded { viewModel.menuInteractionStarted() })
		.accessibilityLabel(viewModel.str("speed", "Speed"))
	}

	/// Checks the current chapter: on TV the popup is the only place showing it.
	private var chaptersMenu: some View {
		Menu {
			ForEach(Array(viewModel.chapters.enumerated()), id: \.offset) { index, chapter in
				menuRow(
					label:
						"\(chapter.name ?? "\(index + 1)") — \(formatTime(chapter.startSec))",
					selected: index == viewModel.currentChapterIndex
				) {
					viewModel.seek(to: chapter.startSec)
				}
			}
		} label: {
			icon("bookmark")
		}
		.menuOrder(.fixed)
		.buttonStyle(.glass)
		.buttonBorderShape(.circle)
		.simultaneousGesture(TapGesture().onEnded { viewModel.menuInteractionStarted() })
		.accessibilityLabel(viewModel.str("chapters", "Chapters"))
	}

	private var moreMenu: some View {
		Menu {
			menuRow(
				label: viewModel.str("zoomToFill", "Zoom to fill"),
				selected: viewModel.isZoomedToFill
			) {
				viewModel.toggleZoomToFill()
			}
			menuRow(
				label: viewModel.str("technicalInfo", "Technical info"),
				selected: viewModel.showTechnicalInfo
			) {
				viewModel.showTechnicalInfo.toggle()
			}
		} label: {
			icon("ellipsis")
		}
		.menuOrder(.fixed)
		.buttonStyle(.glass)
		.buttonBorderShape(.circle)
		.simultaneousGesture(TapGesture().onEnded { viewModel.menuInteractionStarted() })
	}

	private func offsetLabel(_ offset: Double) -> String {
		offset == 0 ? "0 s" : String(format: "%+g s", offset)
	}

	private func trackMenuItems(
		_ items: [TrackMenuItemRecord],
		onSelect: @escaping (TrackMenuItemRecord) -> Void
	) -> some View {
		ForEach(Array(items.enumerated()), id: \.offset) { _, item in
			menuRow(label: item.label, selected: item.selected) {
				onSelect(item)
			}
		}
	}

	private func menuRow(
		label: String, selected: Bool, action: @escaping () -> Void
	) -> some View {
		Button(action: action) {
			if selected {
				Label(label, systemImage: "checkmark")
			} else {
				Text(label)
			}
		}
	}

	// MARK: - Transport icon buttons

	private func iconButton(_ systemName: String, action: @escaping () -> Void) -> some View {
		Button(action: action) {
			icon(systemName)
		}
		.buttonStyle(.glass)
		.buttonBorderShape(.circle)
	}

	private func icon(_ systemName: String) -> some View {
		Image(systemName: systemName)
			.font(.system(size: 22, weight: .semibold))
			.frame(width: 34, height: 34)
	}

	private func seekIconButton(_ prefix: String, _ seconds: Double, action: @escaping () -> Void) -> some View {
		Button(action: action) {
			SeekGlyph(prefix: prefix, seconds: seconds, size: 22)
				.frame(width: 34, height: 34)
		}
		.buttonStyle(.glass)
		.buttonBorderShape(.circle)
	}
}
#endif
