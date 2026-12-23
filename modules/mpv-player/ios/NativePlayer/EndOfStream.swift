import Foundation

/// mpv reports a stream cut off by a lost connection the same way as one that played to its end.
enum EndOfStream {
	/// Containers round their length, and cut-off credits do no harm: only a stop well before
	/// the end counts as a lost connection.
	static let slackSeconds: Double = 60

	static func isCutOff(position: Double, duration: Double) -> Bool {
		guard position.isFinite, duration.isFinite, duration > 0 else { return false }
		return duration - position > slackSeconds
	}
}
