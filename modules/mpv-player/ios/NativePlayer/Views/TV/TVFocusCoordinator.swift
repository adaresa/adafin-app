#if os(tvOS)
import SwiftUI
import UIKit
import os

/// Info-level records: `log show --info --predicate 'subsystem == "com.kvaus.adafin"'`.
/// os.Logger spelled out: this module's own `Logger` shadows it.
enum TVFocusLog {
	static let log = os.Logger(
		subsystem: "com.kvaus.adafin", category: "tvfocus")
}

/// One per layer that can own the remote. `.none`: the VC's recognizers own every press.
enum TVFocusZone: Hashable {
	case none
	case chrome
	case shelf
	case subtitleSearch
	case syncPlay
	case stillWatching
}

/// Tells the layer just made focusable to set its focus. The epoch makes repeat
/// activations distinct, so onChange always fires.
struct TVFocusRequest: Equatable {
	var zone: TVFocusZone
	var epoch: Int
}

/// UIKit decides which layer may hold focus, SwiftUI which control within it.
/// Hosts stay `isUserInteractionEnabled = false` except the active one, and a zone is
/// enabled only once its content is mounted: an empty focusable host let focus fall
/// through to the React Native views behind the player.
final class TVFocusCoordinator: ObservableObject {
	@Published private(set) var focusRequest = TVFocusRequest(zone: .none, epoch: 0)

	private var hostViews: [TVFocusZone: UIView] = [:]
	/// Activation and mounting race in either order; whichever comes second enables.
	private var mountedZones: Set<TVFocusZone> = []
	private(set) var activeZone: TVFocusZone = .none

	func register(_ hostView: UIView, for zone: TVFocusZone) {
		hostViews[zone] = hostView
		hostView.isUserInteractionEnabled = false
	}

	var preferredEnvironments: [UIFocusEnvironment] {
		guard let hostView = hostViews[activeZone] else { return [] }
		return [hostView]
	}

	// MARK: - Zone activation

	func activate(_ zone: TVFocusZone) {
		guard zone != activeZone else { return }
		TVFocusLog.log.info(
			"zone \(String(describing: self.activeZone), privacy: .public) -> \(String(describing: zone), privacy: .public)"
		)
		activeZone = zone
		guard zone != .none else {
			for view in hostViews.values {
				view.isUserInteractionEnabled = false
			}
			return
		}
		// The outgoing host keeps focus until the incoming one claims it: a frame
		// with nothing focused is repaired geometrically (left-most item), not to the
		// preferred one. retireOthers() ends the handover.
		if mountedZones.contains(zone) {
			enableAndKick(zone)
		} else {
			TVFocusLog.log.info(
				"activation deferred: \(String(describing: zone), privacy: .public) content not mounted"
			)
		}
	}

	func contentMounted(_ zone: TVFocusZone) {
		guard !mountedZones.contains(zone) else { return }
		mountedZones.insert(zone)
		TVFocusLog.log.info("content mounted: \(String(describing: zone), privacy: .public)")
		if zone == activeZone {
			enableAndKick(zone)
		}
	}

	func contentUnmounted(_ zone: TVFocusZone) {
		mountedZones.remove(zone)
	}

	/// From viewDidAppear: an activation before the view had a window was dropped.
	func refresh() {
		guard activeZone != .none, mountedZones.contains(activeZone) else { return }
		enableAndKick(activeZone)
	}

	// MARK: - Focus placement

	/// Three frames at 60Hz: a state write and a render, inside the layer's 0.2s fade-in.
	private static let establishGrace: TimeInterval = 0.05

	/// Three beats on separate runloop turns: the layer gates itself to one control
	/// while still out of the focus graph; next turn the host joins (a claim made in
	/// the same transaction as the re-enable is dropped), so the geometric repair can
	/// only land on that control; then the result is checked and the others retired.
	/// The `requestFocusUpdate(to:)` fallback rarely helps: focus can only be given.
	private func enableAndKick(_ zone: TVFocusZone) {
		guard let hostView = hostViews[zone] else { return }
		focusRequest = TVFocusRequest(zone: zone, epoch: focusRequest.epoch + 1)
		DispatchQueue.main.async { [weak self] in
			// A newer activation supersedes this one.
			guard let self, self.activeZone == zone else { return }
			hostView.isUserInteractionEnabled = true
			DispatchQueue.main.asyncAfter(deadline: .now() + Self.establishGrace) {
				guard self.activeZone == zone else { return }
				self.settle(zone, hostView: hostView)
			}
		}
	}

	private func settle(_ zone: TVFocusZone, hostView: UIView) {
		defer { retireOthers(than: zone) }
		guard let focusSystem = UIFocusSystem.focusSystem(for: hostView) else {
			TVFocusLog.log.info("settle skipped: no focus system (not in window yet)")
			return
		}
		if Self.focus(focusSystem.focusedItem, isInside: hostView) {
			TVFocusLog.log.info(
				"focus landed in \(String(describing: zone), privacy: .public): \(String(describing: focusSystem.focusedItem), privacy: .public)"
			)
			return
		}
		focusSystem.requestFocusUpdate(to: hostView)
		focusSystem.updateFocusIfNeeded()
		TVFocusLog.log.info(
			"fallback kick \(String(describing: zone), privacy: .public); engine picked: \(String(describing: focusSystem.focusedItem), privacy: .public)"
		)
	}

	private func retireOthers(than zone: TVFocusZone) {
		for (hostZone, view) in hostViews where hostZone != zone {
			view.isUserInteractionEnabled = false
		}
	}

	/// Walks focus environments, not views: SwiftUI's focus items need not be UIViews.
	private static func focus(_ item: UIFocusItem?, isInside host: UIView) -> Bool {
		var environment: UIFocusEnvironment? = item
		while let current = environment {
			if current === host { return true }
			environment = current.parentFocusEnvironment
		}
		return false
	}
}

// MARK: - SwiftUI integration

/// On a focusable layer's root: reports mounting, and runs `establish` when its host goes live.
@available(tvOS 26.0, *)
struct TVFocusZoneModifier: ViewModifier {
	@ObservedObject var coordinator: TVFocusCoordinator
	let zone: TVFocusZone
	let establish: () -> Void

	func body(content: Content) -> some View {
		content
			.onAppear { coordinator.contentMounted(zone) }
			.onDisappear { coordinator.contentUnmounted(zone) }
			.onChange(of: coordinator.focusRequest) { request in
				guard request.zone == zone else { return }
				establish()
			}
	}
}

@available(tvOS 26.0, *)
extension View {
	func tvFocusZone(
		_ zone: TVFocusZone,
		coordinator: TVFocusCoordinator,
		establish: @escaping () -> Void = {}
	) -> some View {
		modifier(
			TVFocusZoneModifier(coordinator: coordinator, zone: zone, establish: establish))
	}

	/// Gates the layer to one control, names it, and the layer clears `gate` once focus
	/// lands. A layer joining from nothing gets the geometric repair, so the target must
	/// be the only candidate; layers whose target is already left-most may skip the gate.
	/// `.defaultFocus` only counts when the window appears and is ignored in a
	/// ScrollView (FB706321), so the `@FocusState` write is what places focus.
	func tvFocusZone<Value: Hashable>(
		_ zone: TVFocusZone,
		coordinator: TVFocusCoordinator,
		focus: FocusState<Value?>.Binding,
		gate: Binding<Value?> = .constant(nil),
		target: @escaping () -> Value
	) -> some View {
		tvFocusZone(zone, coordinator: coordinator) {
			let value = target()
			TVFocusLog.log.info(
				"establish \(String(describing: zone), privacy: .public) -> \(String(describing: value), privacy: .public)"
			)
			// Gate before the host joins the focus graph next turn.
			gate.wrappedValue = value
			focus.wrappedValue = value
			DispatchQueue.main.async {
				guard focus.wrappedValue != value else { return }
				TVFocusLog.log.info(
					"re-assert \(String(describing: zone), privacy: .public) -> \(String(describing: value), privacy: .public)"
				)
				focus.wrappedValue = value
			}
			// If focus never lands the gate stays, and a gated layer cannot be navigated.
			DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) {
				guard gate.wrappedValue != nil else { return }
				TVFocusLog.log.info(
					"gate released by backstop in \(String(describing: zone), privacy: .public)"
				)
				gate.wrappedValue = nil
			}
		}
	}

	/// Out of the focus graph while a gate names another control. Both modifiers:
	/// `.focusable(false)` on a Button or Menu is undocumented, `.disabled(true)` is
	/// certain, and its dimming falls in the frames the chrome is still fading in.
	@ViewBuilder
	func tvFocusGated<Value: Equatable>(_ gate: Value?, _ id: Value) -> some View {
		if let gate, gate != id {
			focusable(false).disabled(true)
		} else {
			self
		}
	}
}
#endif
