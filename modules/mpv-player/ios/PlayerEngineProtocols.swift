import AVFoundation
import Foundation

struct VideoLoadConfig {
	let url: URL
	/// The URL as JS asked for it: Foundation's parse in `url` can spell it differently (punycode,
	/// percent encoding), and JS recognizes its stream in onLoad only by this string.
	var requestedURL: String?
	var headers: [String: String]?
	var externalSubtitles: [String]?
	var startPosition: Double?
	var autoplay: Bool
	/// MPV subtitle track ID to select on start (1-based, -1 to disable, nil to use default)
	var initialSubtitleId: Int?
	/// MPV audio track ID to select on start (1-based, nil to use default)
	var initialAudioId: Int?
	var loop: Bool
	/// Cache/buffer settings
	var cacheEnabled: String?  // "auto", "yes", or "no"
	var cacheSeconds: Int?     // Seconds of video to buffer
	var demuxerMaxBytes: Int?  // Max cache size in MB
	var demuxerMaxBackBytes: Int?  // Max backward cache size in MB

	init(
		url: URL,
		headers: [String: String]? = nil,
		externalSubtitles: [String]? = nil,
		startPosition: Double? = nil,
		autoplay: Bool = true,
		initialSubtitleId: Int? = nil,
		initialAudioId: Int? = nil,
		loop: Bool = false,
		cacheEnabled: String? = nil,
		cacheSeconds: Int? = nil,
		demuxerMaxBytes: Int? = nil,
		demuxerMaxBackBytes: Int? = nil
	) {
		self.url = url
		self.headers = headers
		self.externalSubtitles = externalSubtitles
		self.startPosition = startPosition
		self.autoplay = autoplay
		self.initialSubtitleId = initialSubtitleId
		self.initialAudioId = initialAudioId
		self.loop = loop
		self.cacheEnabled = cacheEnabled
		self.cacheSeconds = cacheSeconds
		self.demuxerMaxBytes = demuxerMaxBytes
		self.demuxerMaxBackBytes = demuxerMaxBackBytes
	}
}

enum HDRMode {
	case sdr
	case hdr10
	case dolbyVision
	case hlg
}

/// Engine → host callbacks, on the main thread, the same set for every engine. Typed on the transport
/// face: a remote engine reports progress, pause and loading with no layer behind them.
protocol PlayerEngineDelegate: AnyObject {
	func engine(_ engine: TransportEngine, didLoad config: VideoLoadConfig)
	func engine(_ engine: TransportEngine, didUpdateProgress position: Double, duration: Double, cacheSeconds: Double)
	func engine(_ engine: TransportEngine, didChangePause isPaused: Bool)
	func engine(_ engine: TransportEngine, didChangeLoading isLoading: Bool)
	func engine(_ engine: TransportEngine, didBecomeReadyToSeek ready: Bool)
	func engine(_ engine: TransportEngine, didBecomeTracksReady ready: Bool)
	func engine(_ engine: TransportEngine, didChangePictureInPicture isActive: Bool)
	func engine(_ engine: TransportEngine, didFailWithError message: String)
	func engine(_ engine: TransportEngine, didDetectHDRMode mode: HDRMode, fps: Double)
	func engineDidReachEnd(_ engine: TransportEngine)
	/// System seeks (lock screen, Control Center, PiP): a host with its own position bookkeeping seeks itself.
	func engine(_ engine: TransportEngine, requestsSeekTo position: Double)
	func engine(_ engine: TransportEngine, requestsSeekBy offset: Double)
	func engine(_ engine: TransportEngine, requestsPlaying playing: Bool)
}

/// Hosts without position bookkeeping of their own let the engine seek.
extension PlayerEngineDelegate {
	func engine(_ engine: TransportEngine, requestsPlaying playing: Bool) {
		if playing { engine.play() } else { engine.pause() }
	}
	func engine(_ engine: TransportEngine, requestsSeekTo position: Double) {
		engine.seekTo(position: position)
	}

	func engine(_ engine: TransportEngine, requestsSeekBy offset: Double) {
		engine.seekBy(offset: offset)
	}
}

/// The face every host talks to, local or remote; what needs a screen lives in `RenderingEngine`.
protocol TransportEngine: AnyObject {
	var delegate: PlayerEngineDelegate? { get set }
	var intendedPlayState: Bool { get }

	func start() throws
	func loadVideo(config: VideoLoadConfig, force: Bool)
	func play()
	func pause()
	func destroy()
	func shutdown()

	func seekTo(position: Double, exact: Bool)
	func seekBy(offset: Double)
	func requestSeek(to position: Double)
	func requestPlaying(_ playing: Bool)
	func requestSeek(by offset: Double)
	func setSpeed(speed: Double)
	/// False when the engine's target cannot change the playback rate: the chrome then offers none.
	var canChangeSpeed: Bool { get }
	func setMute(_ muted: Bool)
	func getSpeed() -> Double
	func isPaused() -> Bool
	func getCurrentPosition() -> Double
	func getDuration() -> Double
	func setNowPlayingMetadata(_ metadata: [String: String], artworkHeaders: [String: String]?)
	/// The skip buttons of the lock screen and Control Center, in seconds.
	func setSkipIntervals(forward: Double, backward: Double)

	func getSubtitleTracks(completion: @escaping ([[String: Any]]) -> Void)
	func setSubtitleTrack(_ trackId: Int)
	func disableSubtitles()
	func getCurrentSubtitleTrack(completion: @escaping (Int) -> Void)
	func addSubtitleFile(url: String, select: Bool)
	func getAudioTracks(completion: @escaping ([[String: Any]]) -> Void)
	func setAudioTrack(_ trackId: Int)
	func getCurrentAudioTrack(completion: @escaping (Int) -> Void)

	func setAudioDelay(_ seconds: Double)
	func setVolumeBoost(_ percent: Int)
	func setDialogueBoost(_ enabled: Bool)
	func setMonoDownmix(_ enabled: Bool)
}

/// Default arguments, which a protocol requirement cannot carry.
extension TransportEngine {
	var canChangeSpeed: Bool { true }
	func loadVideo(config: VideoLoadConfig) { loadVideo(config: config, force: false) }
	func seekTo(position: Double) { seekTo(position: position, exact: false) }
	func addSubtitleFile(url: String) { addSubtitleFile(url: url, select: true) }
	func setNowPlayingMetadata(_ metadata: [String: String]) { setNowPlayingMetadata(metadata, artworkHeaders: nil) }
}

/// The face of an engine that draws on this device; a remote target has none, and the remote chrome never asks for it.
protocol RenderingEngine: AnyObject {
	var displayLayer: AVSampleBufferDisplayLayer { get }
	/// Off for a clip-only host: no audio session, lock screen controls or automatic picture in picture.
	var backgroundPlayback: Bool { get set }
	var pictureInPictureStopIsRestore: Bool { get }
	var isPictureInPictureStopping: Bool { get }
	var isPictureInPictureStarting: Bool { get }

	func syncSubtitleLayerFrame()
	func setPictureInPictureAutoStartEnabled(_ enabled: Bool)
	func setPictureInPictureHostVisible(_ visible: Bool)
	func startPictureInPicture()
	func stopPictureInPicture()
	func isPictureInPictureSupported() -> Bool
	func isPictureInPictureActive() -> Bool

	func setSubtitlePosition(_ position: Int)
	func setSubtitleClearance(_ points: CGFloat)
	func setSubtitlesHidden(_ hidden: Bool)
	func setSubtitleScale(_ scale: Double)
	func setSubtitleDelay(_ seconds: Double)
	func setSubtitleMarginY(_ margin: Int)
	func setSubtitleAlignX(_ alignment: String)
	func setSubtitleAlignY(_ alignment: String)
	func setSubtitleFontSize(_ size: Int)
	func setSubtitleStyle(config: [String: Any])
	func setSubtitleBackgroundColor(_ color: String)
	func setSubtitleBorderStyle(_ style: String)
	func setSubtitleAssOverride(_ mode: String)

	func setZoomedToFill(_ zoomed: Bool)
	func isZoomedToFill() -> Bool
	func getTechnicalInfo(completion: @escaping ([String: Any]) -> Void)
}

/// Playing a list on a target; the local engine plays one item and keeps the defaults, the Cast engine fills them in.
protocol QueueEngine: AnyObject {
	/// The id of the item the target is on, nil while nothing is loaded or unknown.
	var currentItemId: String? { get }
	/// The target's volume, 0 to 1, nil when the target has no volume of its own.
	var targetVolume: Double? { get }
	func skipToNext()
	func skipToPrevious()
	func enqueue(itemIds: [String])
	func setTargetVolume(_ level: Double)
}

extension QueueEngine {
	var currentItemId: String? { nil }
	var targetVolume: Double? { nil }
	func skipToNext() {}
	func skipToPrevious() {}
	func enqueue(itemIds: [String]) {}
	func setTargetVolume(_ level: Double) {}
}

/// What the native chrome holds, whatever the engine. A remote engine has no screen: the chrome
/// reaches rendering through `engine as? RenderingEngine` and treats its absence as "none".
typealias ChromeEngine = TransportEngine & QueueEngine
/// A local engine: all three faces.
typealias PlayerEngine = ChromeEngine & RenderingEngine

/// Whether the chrome offers picture in picture: only an engine with a screen that can float.
func pictureInPictureSupported(by engine: ChromeEngine?) -> Bool {
	(engine as? RenderingEngine)?.isPictureInPictureSupported() == true
}

/// An engine without the rendering face has no screen on this device: it plays somewhere else.
func isRemoteEngine(_ engine: ChromeEngine?) -> Bool {
	guard let engine else { return false }
	return !(engine is RenderingEngine)
}

/// Technical info for the overlay and JS; an engine without a screen answers an empty table so both settle.
func readTechnicalInfo(from engine: ChromeEngine?, completion: @escaping ([String: Any]) -> Void) {
	guard let rendering = engine as? RenderingEngine else { return completion([:]) }
	rendering.getTechnicalInfo(completion: completion)
}
