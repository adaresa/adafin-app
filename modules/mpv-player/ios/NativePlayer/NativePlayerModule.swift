import ExpoModulesCore

internal final class PlayerAlreadyPresentedException: Exception, @unchecked Sendable {
	override var reason: String {
		"A native player is already presented; call load() to swap the stream instead"
	}
}

internal final class NoActivePlayerException: Exception, @unchecked Sendable {
	override var reason: String {
		"No native player is currently presented"
	}
}

internal final class InvalidStreamUrlException: Exception, @unchecked Sendable {
	override var reason: String {
		"The stream config contains an unparseable URL"
	}
}

internal final class UnsupportedEngineException: GenericException<String>, @unchecked Sendable {
	override var reason: String {
		"The native player does not run the engine \"\(param)\""
	}
}

/// Jellyfin orchestration stays in JS (providers/NativePlayerProvider.tsx). JS must
/// attach every listener before presentPlayer: an event with no listener is dropped.
public class NativePlayerModule: Module {
	private var session: NativePlayerSession?

	public func definition() -> ModuleDefinition {
		Name("NativePlayer")

		Events(
			"onLoad", "onProgress", "onPlaybackStateChange", "onError",
			"onTracksReady", "onPictureInPictureChange",
			"onTrackSelectionRequested", "onSpeedChange",
			"onQualitySelected", "onSubtitleScaleChange",
			"onOrientationChangeRequested",
			"onNextEpisodeRequested", "onPreviousEpisodeRequested",
			"onEpisodeSelected", "onPlaybackEnded", "onDismiss",
			"onSubtitleSearchRequested", "onSubtitleDownloadRequested",
			"onMuteStateChanged", "onSyncPlayAction"
		)

		// MARK: - Lifecycle

		AsyncFunction("presentPlayer") { (config: PlayerPresentConfigRecord, promise: Promise) in
			let kind: NativeEngineKind
			switch PresentRefusal.check(
				presented: self.session != nil,
				streamIsValid: config.stream.toVideoLoadConfig() != nil,
				engine: config.engine
			) {
			case let .success(checkedKind):
				kind = checkedKind
			case .failure(.alreadyPresented):
				promise.reject(PlayerAlreadyPresentedException())
				return
			case .failure(.invalidStream):
				promise.reject(InvalidStreamUrlException())
				return
			case let .failure(.unsupportedEngine(name)):
				promise.reject(UnsupportedEngineException(name))
				return
			}
			let session = NativePlayerSession(
				engine: Self.makeEngine(kind),
				emit: { [weak self] name, payload in
					self?.sendEvent(name, payload)
				},
				onTornDown: { [weak self] in
					self?.session = nil
				},
				presenterProvider: { [weak self] in
					self?.appContext?.utilities?.currentViewController()
				}
			)
			self.session = session
			do {
				try session.present(config: config, promise: promise)
			} catch {
				self.session = nil
				promise.reject(error)
			}
		}.runOnQueue(.main)

		AsyncFunction("load") { (config: PlayerPresentConfigRecord, promise: Promise) in
			guard let session = self.session else {
				promise.reject(NoActivePlayerException())
				return
			}
			guard config.stream.toVideoLoadConfig() != nil else {
				promise.reject(InvalidStreamUrlException())
				return
			}
			session.load(config: config)
			promise.resolve()
		}.runOnQueue(.main)

		AsyncFunction("dismiss") { (promise: Promise) in
			guard let session = self.session else {
				// Idempotent for JS.
				promise.resolve()
				return
			}
			session.dismiss(reason: .programmatic) {
				promise.resolve()
			}
		}.runOnQueue(.main)

		Function("isPresented") { () -> Bool in
			return self.session != nil
		}

		// MARK: - Late-arriving data pushes

		AsyncFunction("updateSyncPlay") { (state: SyncPlayStateRecord?) in
			self.session?.viewModel.updateSyncPlay(state)
		}.runOnQueue(.main)

		AsyncFunction("applySyncPlayCommand") { (command: SyncPlayCommandRecord, promise: Promise) in
			guard let session = self.session else { promise.resolve(false); return }
			session.viewModel.applySyncPlayCommand(command) { applied in promise.resolve(applied) }
		}.runOnQueue(.main)

		AsyncFunction("cancelSyncPlayCommands") { () in
			self.session?.viewModel.cancelSyncPlayCommands()
		}.runOnQueue(.main)

		AsyncFunction("updateSegments") { (segments: [MediaSegmentRecord]) in
			self.session?.viewModel.updateSegments(segments)
		}.runOnQueue(.main)

		AsyncFunction("updateNextEpisode") { (next: NextEpisodeRecord?) in
			self.session?.viewModel.updateNextEpisode(next)
		}.runOnQueue(.main)

		AsyncFunction("updateChapters") { (chapters: [ChapterRecord]) in
			self.session?.viewModel.updateChapters(chapters)
		}.runOnQueue(.main)

		AsyncFunction("updateTrickplay") { (trickplay: TrickplayRecord?) in
			self.session?.viewModel.updateTrickplay(trickplay)
		}.runOnQueue(.main)

		AsyncFunction("updateTrackMenus") { (menus: TrackMenusRecord) in
			self.session?.viewModel.updateTrackMenus(menus)
		}.runOnQueue(.main)

		AsyncFunction("updateMetadata") { (metadata: MetadataRecord) in
			self.session?.viewModel.updateMetadata(metadata)
			self.session?.applyNowPlayingMetadata(metadata)
		}.runOnQueue(.main)

		AsyncFunction("updateEpisodeList") { (episodes: [EpisodeListItemRecord]) in
			self.session?.viewModel.updateEpisodeList(episodes)
		}.runOnQueue(.main)

		AsyncFunction("updateSubtitleSearch") { (state: SubtitleSearchStateRecord) in
			self.session?.viewModel.updateSubtitleSearch(state)
		}.runOnQueue(.main)

		AsyncFunction("showNotice") { (text: String) in
			self.session?.viewModel.showNotice(text)
		}.runOnQueue(.main)

		// Jellyfin remote ToggleMute.
		AsyncFunction("toggleMute") {
			self.session?.viewModel.toggleMute()
		}.runOnQueue(.main)

		AsyncFunction("addExternalSubtitle") { (url: String) in
			self.session?.engine.addSubtitleFile(url: url, select: true)
		}.runOnQueue(.main)

		// MARK: - Transport, for the server's remote control commands

		AsyncFunction("play") {
			self.session?.engine.play()
		}.runOnQueue(.main)

		AsyncFunction("pause") {
			self.session?.engine.pause()
		}.runOnQueue(.main)

		// Through the view model, or the server keeps the pre-seek position until the next report.
		AsyncFunction("seekTo") { (positionSec: Double) in
			self.session?.viewModel.seekFromCoordinator(to: positionSec)
		}.runOnQueue(.main)

		AsyncFunction("setSpeed") { (speed: Double) in
			self.session?.viewModel.setSpeed(speed)
		}.runOnQueue(.main)

		AsyncFunction("getCurrentPosition") { () -> Double in
			return self.session?.engine.getCurrentPosition() ?? 0
		}.runOnQueue(.main)

		AsyncFunction("getDuration") { () -> Double in
			return self.session?.engine.getDuration() ?? 0
		}.runOnQueue(.main)

		// MARK: - Tracks, for the JS identity resolver (utils/jellyfin/subtitleUtils.ts)

		// Getters resolve through completions: mpv reads block on the core and must never
		// run on main (vo_create deadlock, watchdog kill). Main only reads self.session.
		AsyncFunction("getSubtitleTracks") { (promise: Promise) in
			guard let engine = self.session?.engine else { return promise.resolve([[String: Any]]()) }
			engine.getSubtitleTracks { promise.resolve($0) }
		}.runOnQueue(.main)

		AsyncFunction("setSubtitleTrack") { (mpvId: Int) in
			self.session?.engine.setSubtitleTrack(mpvId)
		}.runOnQueue(.main)

		AsyncFunction("disableSubtitles") {
			self.session?.engine.disableSubtitles()
		}.runOnQueue(.main)

		AsyncFunction("getAudioTracks") { (promise: Promise) in
			guard let engine = self.session?.engine else { return promise.resolve([[String: Any]]()) }
			engine.getAudioTracks { promise.resolve($0) }
		}.runOnQueue(.main)

		AsyncFunction("setAudioTrack") { (mpvId: Int) in
			self.session?.engine.setAudioTrack(mpvId)
		}.runOnQueue(.main)

		AsyncFunction("getTechnicalInfo") { (promise: Promise) in
			readTechnicalInfo(from: self.session?.engine) { promise.resolve($0) }
		}.runOnQueue(.main)

		OnDestroy {
			// Synchronous, so the mpv handle and audio session are released.
			self.session?.teardownImmediately()
			self.session = nil
		}
	}

	/// No default case: a new kind does not compile until it is built.
	private static func makeEngine(_ kind: NativeEngineKind) -> ChromeEngine {
		switch kind {
		case .mpv: return MPVPlayerEngine()
		}
	}
}
