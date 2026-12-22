import Combine
import ExpoModulesCore
import Foundation
import QuartzCore
import UIKit

extension PlayerViewModel {
	func applyZoomState() {
		guard let rendering else { return }
		rendering.setZoomedToFill(isZoomedToFill)
		applySubtitleScale()
	}

	/// mpv renders subtitles in source pixels: compensate when a larger video is fitted
	/// down, capped at 3×, to match the embedded player's size.
	func applySubtitleScale() {
		guard let rendering else { return }
		#if os(iOS)
		var effectiveScale = min(subtitleScale, subtitlePlace.largestScale) * subtitleScaleMultiplier
		if let videoWidth, let videoHeight, videoWidth > 0, videoHeight > 0 {
			let surface = playerSurfaceSize
			let pixelScale = SceneGeometry.displayScale()
			let width = Double(surface.width * pixelScale)
			let height = Double(surface.height * pixelScale)
			let widthScale = width / Double(videoWidth)
			let heightScale = height / Double(videoHeight)
			let containScale = min(widthScale, heightScale)
			if containScale > 0, containScale < 1 {
				effectiveScale *= min(1 / containScale, 3)
			}
		}
		rendering.setSubtitleScale((effectiveScale * 100).rounded() / 100)
		#else
		rendering.setSubtitleScale(subtitleScale)
		#endif
	}

	private var playerSurfaceSize: CGSize {
		guard let rendering else { return SceneGeometry.bounds().size }
		let size = rendering.displayLayer.bounds.size
		return size.width > 0 && size.height > 0 ? size : SceneGeometry.bounds().size
	}

	// MARK: Tracks / speed

	func selectSubtitle(_ item: TrackMenuItemRecord) {
		// JS owns selection. Checkmark at once only what needs no reload; JS pushes
		// the real menus either way.
		if !item.requiresReload {
			setSelected(index: item.jellyfinIndex, in: &subtitleMenu)
		}
		emit?("onTrackSelectionRequested", [
			"kind": "subtitle",
			"jellyfinIndex": item.jellyfinIndex,
			"positionSec": displayPosition,
		])
		scheduleAutoHide()
	}

	func selectAudio(_ item: TrackMenuItemRecord) {
		if !item.requiresReload {
			setSelected(index: item.jellyfinIndex, in: &audioMenu)
		}
		emit?("onTrackSelectionRequested", [
			"kind": "audio",
			"jellyfinIndex": item.jellyfinIndex,
			"positionSec": displayPosition,
		])
		scheduleAutoHide()
	}

	// MARK: Subtitle search

	/// Searches at once when there is nothing to show (fresh item or an error).
	func openSubtitleSearch() {
		haptic()
		showSubtitleSearch = true
		scheduleAutoHide()
		if subtitleSearchStatus == "idle" || subtitleSearchStatus == "error" {
			requestSubtitleSearch(language: subtitleSearchLanguage)
		}
	}

	#if os(tvOS)
	/// The panel opens with the chrome hidden, so closing gives the remote back to it.
	func closeSubtitleSearch() {
		showSubtitleSearch = false
		showControls()
	}
	#endif

	func requestSubtitleSearch(language: String) {
		// Not mid-download: the answer would re-enable the rows under it.
		guard downloadingResultId == nil else { return }
		subtitleSearchLanguage = language
		subtitleSearchStatus = "searching"
		subtitleSearchResults = []
		subtitleSearchError = nil
		emit?("onSubtitleSearchRequested", ["language": language])
	}

	func downloadSubtitleResult(_ result: SubtitleSearchResultRecord) {
		// One at a time: it ends in a swap or a pushed terminal state.
		guard downloadingResultId == nil else { return }
		haptic()
		downloadingResultId = result.id
		subtitleSearchStatus = "downloading"
		emit?("onSubtitleDownloadRequested", [
			"resultId": result.id,
			"positionSec": displayPosition,
		])
	}

	/// "applied" closes the sheet and resets, so the next open searches afresh.
	func updateSubtitleSearch(_ state: SubtitleSearchStateRecord) {
		subtitleSearchError = state.errorMessage
		if state.status != "downloading" {
			downloadingResultId = nil
		}
		if state.status == "applied" {
			showSubtitleSearch = false
			subtitleSearchStatus = "idle"
			subtitleSearchResults = []
		} else {
			subtitleSearchStatus = state.status
			subtitleSearchResults = state.results
		}
	}

	private func setSelected(index: Int, in menu: inout [TrackMenuItemRecord]) {
		// Expo's @Field is a class, so mutating `selected` is invisible to @Published.
		objectWillChange.send()
		for i in menu.indices {
			menu[i].selected = menu[i].jellyfinIndex == index
		}
	}

	func setSpeed(_ newSpeed: Double) {
		guard capabilities.speed else { return }
		guard !isSyncPlayActive else { return }
		// A deliberate choice wins over a hold.
		isHoldSpeedActive = false
		speedBeforeHold = nil
		speed = newSpeed
		engine?.setSpeed(speed: newSpeed)
		emit?("onSpeedChange", ["speed": newSpeed])
		scheduleAutoHide()
	}

	// MARK: Press-and-hold 2×

	/// 2.0 reads "2×", 1.5 reads "1.5×".
	var holdSpeedLabel: String {
		let trimmed = holdToSpeedRate.truncatingRemainder(dividingBy: 1) == 0
			? String(Int(holdToSpeedRate))
			: String(holdToSpeedRate)
		return "\(trimmed)×"
	}

	/// Never emits onSpeedChange: the held rate must not persist as the user's speed.
	func beginHoldSpeed() {
		guard !isSyncPlayActive else { return }
		guard holdToSpeedEnabled, capabilities.speed, holdToSpeedRate > 0, !isHoldSpeedActive,
			isPlaying, !controlsLocked, !showStillWatching, errorMessage == nil
		else { return }
		speedBeforeHold = speed
		isHoldSpeedActive = true
		haptic()
		speed = holdToSpeedRate
		engine?.setSpeed(speed: holdToSpeedRate)
	}

	func endHoldSpeed() {
		guard isHoldSpeedActive else { return }
		isHoldSpeedActive = false
		let restore = speedBeforeHold ?? 1.0
		speedBeforeHold = nil
		speed = restore
		engine?.setSpeed(speed: restore)
	}

	/// Always renegotiates in JS, so no optimistic checkmark.
	func selectQuality(_ item: TrackMenuItemRecord) {
		emit?("onQualitySelected", [
			"bitrateValue": item.jellyfinIndex,
			"positionSec": displayPosition,
		])
		scheduleAutoHide()
	}

	/// JS persists it as the global subtitleSize setting.
	func setSubtitleScale(_ scale: Double) {
		guard !subtitleScaleLocked else { return }
		subtitleScale = min(max((scale * 10).rounded() / 10, 0.1), 3)
		applySubtitleScale()
		emit?("onSubtitleScaleChange", ["scale": subtitleScale])
		scheduleAutoHide()
	}
}
