import Combine
import Foundation

/// The ~30Hz clock, kept off PlayerViewModel: rebuilding the button behind an open UIMenu
/// greys out its items. The menu-bearing bars must never observe this object.
final class PlaybackTimeModel: ObservableObject {
	/// Interpolated between the renderer's 1Hz ticks, seconds. Never weaken the
	/// renderer's progress throttle instead: it is battery-critical.
	@Published var displayPosition: Double = 0
	@Published var cacheSeconds: Double = 0
}
