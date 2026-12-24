import Foundation

@main
struct EndOfStreamTests {
	static func main() {
		// Half way through an episode: the connection went.
		precondition(EndOfStream.isCutOff(position: 700, duration: 1400))
		// The end, and a container a few seconds longer than its video.
		precondition(!EndOfStream.isCutOff(position: 1400, duration: 1400))
		precondition(!EndOfStream.isCutOff(position: 1385, duration: 1400))
		// Live TV and a stream that never opened have no length to measure against.
		precondition(!EndOfStream.isCutOff(position: 700, duration: 0))
		precondition(!EndOfStream.isCutOff(position: 700, duration: .infinity))
		precondition(!EndOfStream.isCutOff(position: .nan, duration: 1400))
		print("PASS: a stream cut off by a lost connection is told apart from one that ended")
	}
}
