import UIKit
import MPVKit
import CoreMedia
import CoreVideo
import AVFoundation

protocol MPVLayerRendererDelegate: AnyObject {
    /// `loadGeneration` names the load whose file produced the position.
    func renderer(_ renderer: MPVLayerRenderer, didUpdatePosition position: Double, duration: Double, cacheSeconds: Double, loadGeneration: UInt)
    func renderer(_ renderer: MPVLayerRenderer, didChangePause isPaused: Bool)
    func renderer(_ renderer: MPVLayerRenderer, didChangeLoading isLoading: Bool)
    func renderer(_ renderer: MPVLayerRenderer, didBecomeReadyToSeek: Bool)
    func renderer(_ renderer: MPVLayerRenderer, didBecomeTracksReady: Bool)
    func renderer(_ renderer: MPVLayerRenderer, didDetectHDRMode mode: HDRMode, fps: Double)
    func renderer(_ renderer: MPVLayerRenderer, didSelectAudioOutput audioOutput: String)
    func rendererPlaybackDidRestart(_ renderer: MPVLayerRenderer, loadGeneration: UInt)
    /// A genuine end of file only, never the stop or quit of a teardown.
    func rendererDidReachEnd(_ renderer: MPVLayerRenderer)
    /// The load's file could not be opened, or broke while playing: nothing more plays from it.
    func renderer(_ renderer: MPVLayerRenderer, didFailWithError message: String, loadGeneration: UInt)
}

/// mpv through vo_avfoundation into an AVSampleBufferDisplayLayer (which picture in picture needs).
/// Lifecycle and playback here; the rest is in the `MPVLayerRenderer+*.swift` extensions.
final class MPVLayerRenderer {
    enum RendererError: Error {
        case mpvCreationFailed
        case mpvInitialization(Int32)
    }

    let displayLayer: AVSampleBufferDisplayLayer
    let queue: DispatchQueue
    let stateQueue = DispatchQueue(label: "mpv.avfoundation.state", attributes: .concurrent)

    static let queueKey = DispatchSpecificKey<Bool>()

    // deinit can run on a stateQueue worker; a stateQueue.sync from there traps (see mpv-on-apple).
    static let stateQueueKey = DispatchSpecificKey<Bool>()

    var isOnStateQueue: Bool {
        DispatchQueue.getSpecific(key: Self.stateQueueKey) == true
    }

    var mpv: OpaquePointer?

    // Owned by the mpv queue; only screen geometry is captured on main. Zoom leaves the style alone.
    var subtitleStyle = SubtitleLayout()
    var subtitleViewport = CGSize.zero
    var subtitleClearance: CGFloat = 0
    var subtitlesHidden = false
    var subtitleCanvas = CGSize.zero
    var subtitleFill = false
    var subtitleASSMetadata: String?
    var subtitleASSLayout: ASSSubtitleLayout?
    var subtitleASSOverrides: [String] = []
    static let compositesSubtitles: Bool = {
        #if os(tvOS) || targetEnvironment(simulator)
        return false
        #else
        return true
        #endif
    }()

    var pendingExternalSubtitles: [String] = []
    var initialSubtitleId: Int?
    var initialAudioId: Int?

    var _isRunning = false
    var _isStopping = false
    var _isMuted = false
    var routeChangeObserver: NSObjectProtocol?

    var isRunning: Bool {
        get {
            if isOnStateQueue { return _isRunning }
            return stateQueue.sync { _isRunning }
        }
        set { stateQueue.async(flags: .barrier) { [weak self] in self?._isRunning = newValue } }
    }

    var isStopping: Bool {
        get {
            if isOnStateQueue { return _isStopping }
            return stateQueue.sync { _isStopping }
        }
        set {  // Must be sync for stop() to work
            if isOnStateQueue {
                _isStopping = newValue
                return
            }
            stateQueue.sync(flags: .barrier) { _isStopping = newValue }
        }
    }

    /// Survives mpv re-creation. Sync setter: start() reads it on the render queue right after
    /// setMute writes it, and a stale value would leave playback audible.
    var isMuted: Bool {
        get { stateQueue.sync { _isMuted } }
        set { stateQueue.sync(flags: .barrier) { _isMuted = newValue } }
    }

    var statusObservation: NSKeyValueObservation?

    /// Only touched on `queue`, like the wake recovery.
    var decoderResetBudget = DecoderResetBudget()
    #if os(iOS)
    var videoToolboxRecovery = VideoToolboxRecovery()
    #endif

    /// Recovery restores exactly this, so a device told to software-decode stays that way.
    var configuredHwdec = "videotoolbox"

    /// Only touched on `queue`, by the event handlers.
    var isDeinterlaceFilterOn = false

    weak var delegate: MPVLayerRendererDelegate?

    var _cachedDuration: Double = 0
    var _cachedPosition: Double = 0
    var _cachedCacheSeconds: Double = 0
    var _isPaused: Bool = true
    var _playbackSpeed: Double = 1.0
    var _isLoading: Bool = false
    var _isReadyToSeek: Bool = false
    var _isSeeking: Bool = false
    /// Queue-confined: loads whose file mpv has not started yet, oldest first. A start is matched
    /// by the playlist entry from the loadfile reply, because a replaced load never starts.
    var pendingLoads: [(generation: UInt, entryId: Int64?)] = []
    var latestLoadGeneration: UInt = 0
    var activeLoadGeneration: UInt = 0
    /// Queue-confined: what the latest load asked for, and whether it may still try once more with new CAs.
    var latestLoadSource: (url: URL, headers: [String: String]?)?
    var canRetryWithNewCAs = false
    /// The latest load's subtitle servers that failed, and those asked once more; see `addSubtitle`.
    var failedSubtitleServers: Set<String> = []
    var subtitleServersAskedAgain: Set<String> = []
    /// Position updates dropped while a load waits for its file; logged at START_FILE.
    var skippedReplacedFileUpdates = 0

    /// Until mpv starts the new file, time-pos, duration and pause describe the old one. They are
    /// held back: a stale position near the old file's end would mark the new item played.
    var isLoadPending: Bool { activeLoadGeneration != latestLoadGeneration }

    // time-pos fires every frame; reports are throttled to 1/s except while seeking. Keep it.
    var lastProgressUpdateTime: CFAbsoluteTime = 0

    var cachedDuration: Double {
        get { stateQueue.sync { _cachedDuration } }
        set { stateQueue.async(flags: .barrier) { [weak self] in self?._cachedDuration = newValue } }
    }
    var cachedPosition: Double {
        get { stateQueue.sync { _cachedPosition } }
        set { stateQueue.async(flags: .barrier) { [weak self] in self?._cachedPosition = newValue } }
    }
    var cachedCacheSeconds: Double {
        get { stateQueue.sync { _cachedCacheSeconds } }
        set { stateQueue.async(flags: .barrier) { [weak self] in self?._cachedCacheSeconds = newValue } }
    }
    var isPaused: Bool {
        get { stateQueue.sync { _isPaused } }
        set { stateQueue.async(flags: .barrier) { [weak self] in self?._isPaused = newValue } }
    }
    var playbackSpeed: Double {
        get { stateQueue.sync { _playbackSpeed } }
        set { stateQueue.async(flags: .barrier) { [weak self] in self?._playbackSpeed = newValue } }
    }
    var isLoading: Bool {
        get { stateQueue.sync { _isLoading } }
        set { stateQueue.async(flags: .barrier) { [weak self] in self?._isLoading = newValue } }
    }
    var isReadyToSeek: Bool {
        get { stateQueue.sync { _isReadyToSeek } }
        set { stateQueue.async(flags: .barrier) { [weak self] in self?._isReadyToSeek = newValue } }
    }
    var isSeeking: Bool {
        get { stateQueue.sync { _isSeeking } }
        set { stateQueue.async(flags: .barrier) { [weak self] in self?._isSeeking = newValue } }
    }

    var isPausedState: Bool {
        return isPaused
    }

    init(displayLayer: AVSampleBufferDisplayLayer) {
        self.displayLayer = displayLayer
        self.queue = DispatchQueue(label: "mpv.avfoundation", qos: .userInitiated)
        queue.setSpecific(key: Self.queueKey, value: true)
        stateQueue.setSpecific(key: Self.stateQueueKey, value: true)
        observeDisplayLayerStatus()
    }

    deinit {
        stop()
    }

    func start() throws {
        guard !isRunning else { return }
        guard let handle = mpv_create() else {
            throw RendererError.mpvCreationFailed
        }
        mpv = handle
        subtitleASSMetadata = nil
        subtitleASSLayout = nil
        subtitleASSOverrides = []

        // "info" carries the AO/VO summaries; the log handler filters what reaches the app log.
        checkError(mpv_request_log_messages(handle, "info"))

        logAudioRoute("player start")
        routeChangeObserver = NotificationCenter.default.addObserver(
            forName: AVAudioSession.routeChangeNotification, object: nil, queue: nil
        ) { [weak self] note in
            let reason = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt ?? 0
            self?.logAudioRoute("route change, reason=\(reason)")
        }

        // The VO does not retain the layer; stop() keeps it alive until the handle is destroyed.
        let layerPtrInt = Int(bitPattern: Unmanaged.passUnretained(displayLayer).toOpaque())
        var displayLayerPtr = Int64(layerPtrInt)
        checkError(mpv_set_option(handle, "wid", MPV_FORMAT_INT64, &displayLayerPtr))

        checkError(mpv_set_option_string(handle, "vo", "avfoundation"))

        // Must come right after vo, before hwdec, or tvOS freezes on exit (see mpv-on-apple).
        checkError(mpv_set_option_string(handle, "avfoundation-composite-osd", Self.compositesSubtitles ? "yes" : "no"))

        #if targetEnvironment(simulator)
        configuredHwdec = "no"
        #else
        configuredHwdec = "videotoolbox"
        #endif
        checkError(mpv_set_option_string(handle, "hwdec", configuredHwdec))
        checkError(mpv_set_option_string(handle, "hwdec-codecs", "all"))
        checkError(mpv_set_option_string(handle, "hwdec-software-fallback", "yes"))

        // Each load then names the CAs iOS trusts for its server (see `prepareTls`).
        checkError(mpv_set_option_string(handle, "tls-verify", "yes"))

        #if os(tvOS)
        checkError(mpv_set_option_string(handle, "target-colorspace-hint", "yes"))
        #endif

        // Never the avfoundation AO: its clock stutters video over HDMI (see mpv-on-apple).
        #if os(tvOS)
        checkError(mpv_set_option_string(handle, "ao", "audiounit"))
        #endif

        checkError(mpv_set_option_string(mpv, "sub-scale-with-window", "no"))
        checkError(mpv_set_option_string(mpv, "sub-use-margins", "no"))
        checkError(mpv_set_option_string(mpv, "subs-match-os-language", "yes"))
        checkError(mpv_set_option_string(mpv, "subs-fallback", "yes"))
        checkError(mpv_set_option_string(mpv, "sub-vsfilter-bidi-compat", "yes"))

        // Before mpv_initialize: libass reads the config dir once, at init.
        setupSubtitleFonts(handle)

        let initStatus = mpv_initialize(handle)
        guard initStatus >= 0 else {
            throw RendererError.mpvInitialization(initStatus)
        }

        // A fresh instance starts audible, which would contradict JS.
        if isMuted {
            setProperty(name: "mute", value: "yes")
        }

        observeProperties()

        mpv_set_wakeup_callback(handle, { ctx in
            guard let ctx = ctx else { return }
            let instance = Unmanaged<MPVLayerRenderer>.fromOpaque(ctx).takeUnretainedValue()
            instance.processEvents()
        }, Unmanaged.passUnretained(self).toOpaque())
        isRunning = true
    }

    func stop() {
        if isStopping { return }
        if !isRunning, mpv == nil { return }
        isRunning = false
        isStopping = true

        statusObservation?.invalidate()
        statusObservation = nil

        if let routeChangeObserver {
            NotificationCenter.default.removeObserver(routeChangeObserver)
            self.routeChangeObserver = nil
        }

        queue.async { [weak self] in
            self?.pendingLoads.removeAll()
            self?.latestLoadGeneration = 0
            self?.activeLoadGeneration = 0
            self?.latestLoadSource = nil
            self?.skippedReplacedFileUpdates = 0
        }

        if let handle = mpv {
            mpv_set_wakeup_callback(handle, nil, nil)
            mpv = nil  // Clear immediately so nothing else uses it

            // The VO messages the layer until the core is destroyed, after stop() returns, so pin
            // it and release it on main (see mpv-on-apple).
            let pinnedLayer = Unmanaged.passRetained(displayLayer)

            // Never queue.sync here (the onQueue deadlock), and never capture self (deinit).
            // The serial queue runs the drain after pending calls on this handle.
            queue.async {
                Self.quitAndDrain(handle)
                // mpv_terminate_destroy may need the main thread, so not on this queue either.
                DispatchQueue.global(qos: .userInitiated).async {
                    // Returns once the core has joined the vo thread.
                    mpv_terminate_destroy(handle)
                    // async, never sync: main may be the thread waiting on us.
                    DispatchQueue.main.async {
                        pinnedLayer.release()
                    }
                }
            }
        }

        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            if #available(iOS 18.0, tvOS 17.0, *) {
                self.displayLayer.sampleBufferRenderer.flush(removingDisplayedImage: true, completionHandler: nil)
            } else {
                self.displayLayer.flushAndRemoveImage()
            }
        }

        isStopping = false
    }

    func load(
        url: URL,
        with preset: PlayerPreset,
        headers: [String: String]? = nil,
        startPosition: Double? = nil,
        externalSubtitles: [String]? = nil,
        initialSubtitleId: Int? = nil,
        initialAudioId: Int? = nil,
        loop: Bool = false,
        cacheEnabled: String? = nil,
        cacheSeconds: Int? = nil,
        demuxerMaxBytes: Int? = nil,
        demuxerMaxBackBytes: Int? = nil,
        loadGeneration: UInt
    ) {
        queue.async { [weak self] in
            guard let self else { return }
            // Assigned on the queue: the event handlers that read them run there.
            self.pendingExternalSubtitles = externalSubtitles ?? []
            self.initialSubtitleId = initialSubtitleId
            self.initialAudioId = initialAudioId
            self.isLoading = true
            self.isReadyToSeek = false
            self.decoderResetBudget = DecoderResetBudget()
            DispatchQueue.main.async { [weak self] in
                guard let self else { return }
                self.delegate?.renderer(self, didChangeLoading: true)
            }

            // mpv must not open its audio output before the audio session is applied.
            PlayerAudioSession.shared.waitForPendingChanges()

            guard let handle = self.mpv else { return }

            self.apply(commands: preset.commands, on: handle)
            self.command(handle, ["stop"])
            self.updateHTTPHeaders(headers, on: handle)

            self.setProperty(name: "loop-file", value: loop ? "inf" : "no")

            if let cacheMode = cacheEnabled {
                self.setProperty(name: "cache", value: cacheMode)
            }
            if let cacheSecs = cacheSeconds {
                self.setProperty(name: "cache-secs", value: String(cacheSecs))
            }
            if let maxBytes = demuxerMaxBytes {
                self.setProperty(name: "demuxer-max-bytes", value: "\(maxBytes)MiB")
            }
            if let maxBackBytes = demuxerMaxBackBytes {
                self.setProperty(name: "demuxer-max-back-bytes", value: "\(maxBackBytes)MiB")
            }

            // `start` outlives a loadfile; "none", never "0" (see video-start).
            if let startPos = startPosition, startPos > 0 {
                self.setProperty(name: "start", value: String(format: "%.2f", startPos))
            } else {
                self.setProperty(name: "start", value: "none")
            }
            // The duration event reports this as the position until time-pos arrives; left at 0
            // it once cleared a resumed item's resume point.
            self.cachedPosition = max(0, startPosition ?? 0)
            if let audioId = self.initialAudioId, audioId > 0 {
                self.setAudioTrack(audioId)
            }
            if self.pendingExternalSubtitles.isEmpty {
                if let subId = self.initialSubtitleId {
                    self.setSubtitleTrack(subId)
                } else {
                    self.disableSubtitles()
                }
            } else {
                self.disableSubtitles()
            }
            self.latestLoadGeneration = loadGeneration
            self.latestLoadSource = (url, headers)
            self.canRetryWithNewCAs = true
            self.failedSubtitleServers = []
            self.subtitleServersAskedAgain = []
            let trusted = self.prepareTls(for: url, on: handle)
            // The handshake can take seconds: the player may have been closed meanwhile.
            guard self.mpv == handle else { return }
            guard trusted else {
                self.reportFailure(MpvTls.notTrusted, loadGeneration: loadGeneration)
                return
            }
            self.loadFile(url, on: handle, loadGeneration: loadGeneration)
        }
    }

    /// On `queue`. Async like the stop before it, so mpv runs them in order; the reply names the new entry.
    func loadFile(_ url: URL, on handle: OpaquePointer, loadGeneration: UInt) {
        let target = url.isFileURL ? url.path : url.absoluteString
        pendingLoads.append((loadGeneration, nil))
        let status = command(handle, ["loadfile", target, "replace"], replyUserdata: UInt64(loadGeneration))
        if status < 0 {
            // No reply or start will come; the old file's positions stay held back.
            pendingLoads.removeAll { $0.generation == loadGeneration }
            reportFailure(status, loadGeneration: loadGeneration)
            Logger.shared.log("loadfile was refused (\(status)), positions stay held back", type: "Error")
        }
    }

    func applyPreset(_ preset: PlayerPreset) {
        guard let handle = mpv else { return }
        queue.async { [weak self] in
            guard let self else { return }
            self.apply(commands: preset.commands, on: handle)
        }
    }

    /// Mutes the player, not the device. Retained across mpv re-creation.
    func setMute(_ muted: Bool) {
        isMuted = muted
        setProperty(name: "mute", value: muted ? "yes" : "no")
    }

    // MARK: - Playback Controls

    func play() {
        // Session active first, then unpause, or the audio unit fails to start.
        onQueue {
            PlayerAudioSession.shared.waitForPendingChanges()
        }
        setProperty(name: "pause", value: "no")
    }

    func pausePlayback() {
        setProperty(name: "pause", value: "yes")
    }

    func togglePause() {
        if isPaused { play() } else { pausePlayback() }
    }

    func seek(to seconds: Double, exact: Bool = false) {
        guard mpv != nil else { return }
        let clamped = max(0, seconds)
        cachedPosition = clamped
        onQueue { [weak self] in
            guard let self, let handle = self.mpv else { return }
            self.commandSync(handle, ["seek", String(clamped), exact ? "absolute+exact" : "absolute"])
        }
    }

    func seek(by seconds: Double) {
        guard mpv != nil else { return }
        let newPosition = max(0, cachedPosition + seconds)
        cachedPosition = newPosition
        onQueue { [weak self] in
            guard let self, let handle = self.mpv else { return }
            self.commandSync(handle, ["seek", String(seconds), "relative"])
        }
    }

    func setSpeed(_ speed: Double) {
        playbackSpeed = speed
        setProperty(name: "speed", value: String(speed))
    }

    func getSpeed() -> Double {
        // The cached mirror: a blocking mpv read here may run on main (see onQueue).
        return playbackSpeed
    }
}
