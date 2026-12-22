#if os(iOS)
import SwiftUI

/// Chapter and end time, the scrubber, and the named actions. While scrubbing only the
/// scrubber and its preview stay.
struct PlayerBottomBar: View {
	@ObservedObject var viewModel: PlayerViewModel
	@ObservedObject var time: PlaybackTimeModel
	let wide: Bool

	/// The empty part of the chapter name's target, above its text.
	static let chapterInset: CGFloat = 14

	private static let endsAtFormatter: DateFormatter = {
		let formatter = DateFormatter()
		// 12 or 24 hours, as the phone's own clock.
		formatter.locale = .autoupdatingCurrent
		formatter.dateStyle = .none
		formatter.timeStyle = .short
		return formatter
	}()

	private var position: Double {
		viewModel.isScrubbing ? viewModel.scrubPosition : time.displayPosition
	}
	private var remaining: Double { max(0, viewModel.duration - position) }
	private var aside: Double { viewModel.isScrubbing ? 0 : 1 }

	var body: some View {
		VStack(spacing: 0) {
			// Low screens: the targets keep their height and share the empty part of it.
			info.opacity(aside).padding(.bottom, wide ? -12 : 0)
			if wide {
				HStack(spacing: 14) {
					timeLabel(formatTime(position))
					scrubber
					timeLabel("-" + formatTime(remaining))
				}
			} else {
				scrubber
				HStack {
					timeLabel(formatTime(position))
					Spacer()
					timeLabel("-" + formatTime(remaining))
				}
				.padding(.top, -6)
			}
			actions
				.padding(.top, wide ? -6 : 10)
				.opacity(aside)
		}
		.animation(.easeOut(duration: 0.16), value: viewModel.isScrubbing)
	}

	private var scrubber: some View {
		ScrubberView(viewModel: viewModel, time: time)
			.disabled(viewModel.duration <= 0)
	}

	private func timeLabel(_ text: String) -> some View {
		Text(text)
			.font(PlayerTheme.label.monospacedDigit())
			.foregroundStyle(PlayerTheme.text)
			.fixedSize()
			// Zeros before the video is known read as a broken one.
			.opacity(viewModel.duration > 0 ? 1 : 0)
			.accessibilityHidden(true)
	}

	// MARK: - Above the scrubber

	private var info: some View {
		HStack(spacing: 0) {
			if viewModel.chapters.count > 1 {
				Button { open(.chapters) } label: {
					HStack(spacing: 4) {
						Text(viewModel.chapterName(at: position) ?? viewModel.str("chapters", "Chapters"))
							.lineLimit(1)
						Image(systemName: "chevron.forward").font(.system(size: 10, weight: .semibold))
					}
					.font(PlayerTheme.caption)
					.foregroundStyle(PlayerTheme.textBody)
					.frame(minHeight: PlayerTheme.target)
					.padding(.trailing, 8)
					.contentShape(Rectangle())
				}
				.buttonStyle(PlayerPressStyle())
				.accessibilityLabel(viewModel.str("chapters", "Chapters"))
				.accessibilityValue(viewModel.chapterName(at: position) ?? "")
			}
			Spacer(minLength: 12)
			if viewModel.sleepTimerMinutes != nil, let end = viewModel.sleepTimerEndDate {
				// Its own tick: the display-link clock stops while paused.
				TimelineView(.periodic(from: .now, by: 1)) { context in
					HStack(spacing: 4) {
						Image(systemName: "moon.zzz.fill")
							.accessibilityLabel(viewModel.str("sleepTimer", "Sleep timer"))
						Text(formatTime(max(0, end.timeIntervalSince(context.date))))
					}
				}
				.padding(.trailing, 14)
			}
			if viewModel.duration > 0 {
				Text(endsAtLabel).lineLimit(1)
			}
		}
		.font(PlayerTheme.caption.monospacedDigit())
		.foregroundStyle(PlayerTheme.textBody)
		.frame(minHeight: 24)
	}

	/// A translation without %TIME% gets the time appended. Not speed-adjusted, as in JS.
	private var endsAtLabel: String {
		let time = Self.endsAtFormatter.string(from: Date().addingTimeInterval(remaining))
		let template = viewModel.str("endsAt", "Ends at %TIME%")
		if template.contains("%TIME%") {
			return template.replacingOccurrences(of: "%TIME%", with: time)
		}
		return "\(template) \(time)"
	}

	// MARK: - Actions

	private var hasNext: Bool {
		viewModel.isSyncPlayActive ? viewModel.syncPlay?.hasNext == true : viewModel.nextEpisode != nil
	}

	private var actions: some View {
		// Each takes its label's width and the rest is shared out between them: equal widths cut
		// off or crowd the long labels while the short ones have room to spare.
		HStack(alignment: .top, spacing: 0) {
			Spacer(minLength: 0)
			if !viewModel.isSyncPlayActive && !viewModel.episodeList.isEmpty {
				action("rectangle.stack", viewModel.str("episodes", "Episodes")) { open(.episodes) }
				gap
			}
			if !viewModel.audioMenu.isEmpty || !viewModel.subtitleMenu.isEmpty {
				action("captions.bubble", viewModel.str("audioAndSubtitles", "Audio & subtitles")) {
					open(.tracks)
				}
				gap
			}
			if hasNext {
				action("forward.end", viewModel.str("nextEpisode", "Next episode")) {
					viewModel.playNextEpisode()
				}
				gap
			}
			action("ellipsis", viewModel.str("more", "More")) { open(.more) }
			Spacer(minLength: 0)
		}
		.frame(maxWidth: .infinity)
	}

	private var gap: some View { Spacer(minLength: 10) }

	private func open(_ kind: PlayerPanelKind) {
		viewModel.haptic()
		withAnimation(PlayerTheme.fade) { viewModel.panel = kind }
	}

	private func action(
		_ systemName: String, _ label: String, perform: @escaping () -> Void
	) -> some View {
		Button(action: perform) {
			Group {
				if wide {
					HStack(spacing: 8) {
						Image(systemName: systemName).font(.system(size: 18, weight: .medium))
						Text(label).font(PlayerTheme.label).lineLimit(1).minimumScaleFactor(0.8)
					}
				} else {
					VStack(spacing: 5) {
						Image(systemName: systemName)
							.font(.system(size: 20, weight: .medium))
							.frame(height: 24)
						// Two lines for large text on a narrow phone.
						Text(label).font(PlayerTheme.caption).lineLimit(2).minimumScaleFactor(0.8)
							.multilineTextAlignment(.center)
					}
				}
			}
			.foregroundStyle(PlayerTheme.text)
			.frame(minWidth: 48, minHeight: 48)
			.contentShape(Rectangle())
		}
		.buttonStyle(PlayerPressStyle())
		.accessibilityLabel(label)
	}
}
#endif
