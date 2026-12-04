import Foundation

enum CastEngineError: Error {
  case noSession
}

/// Plays Jellyfin items on the Cast receiver behind the transport and queue faces: the media channel
/// carries play, pause and in-place seeks, the bus the rest. Main thread; getters read a locked copy.
final class CastEngine: ChromeEngine {
  /// Runs a block after a delay in ms and returns its cancel: the main queue in the app, a manual clock in checks.
  typealias Delivery = (Double, @escaping () -> Void) -> (() -> Void)

  static let noSessionError = "No connected Cast session"
  static let urlLoadError = "The Cast engine plays Jellyfin items, not URLs"
  static let playbackError = "The receiver stopped on a playback error"
  static let sessionReplacedError = "The Cast session was replaced"
  static let positionError = "The position is out of the receiver's range"
  static let noCompatibleStream = "NoCompatibleStream"

  weak var delegate: PlayerEngineDelegate?
  weak var bindingListener: CastBindingListener?
  var intendedPlayState = false

  /// Nil unless known: the receiver keeps its app's first sender's identity; media at binding means another's.
  private(set) var receiverIdentityIsOurs: Bool?

  var receiverServer: ReceiverServer
  private let sessions: CastSessionSource
  private let hub: ReceiverChannelHub
  let deliver: Delivery
  let log: (String) -> Void

  var session: CastSessionPort?
  // The id bound with: an ended Android CastSession answers null, so its end is matched on this.
  var boundSessionId: String?
  var media: CastMediaPort?
  private var bus: ReceiverSubscription?
  // The hub, the session source and the media client hold their listeners weakly: the engine keeps them.
  private var mediaEar: MediaEar?
  private var busEar: BusEar?
  private var sessionEar: SessionEar?

  // What the last status said. `ours` is nil without media, or for another sender's (no customData).
  var ours: ReceiverCustomData?
  var hasMedia = false
  var playerState = State.unknown
  var idleReason: String?
  var position = 0.0
  var itemDuration = 0.0
  var volume: Double?
  var playSessionId: String?

  // customData misses track changes: the latest of bus report and request wins until the next play session.
  var chosenAudio: Int?
  var chosenSubtitle: Int?

  var reportedPause: Bool?
  var reportedLoading: Bool?
  var readyToSeekFor: String?
  var cancelTick: (() -> Void)?

  // A reload for a bus Seek or a track change. The position holds its target until the new play session
  // reports: the old customData with the new currentTime would land on the old start plus the new time.
  struct Reload {
    let tracker: ReceiverLoadTracker
    let cancelTimer: () -> Void
    let undo: () -> Void
    let itemId: String?
  }

  var reload: Reload?

  final class PendingLoad {
    let tracker: ReceiverLoadTracker
    let completion: (CastLoadResult) -> Void
    var cancelTimer: () -> Void = {}

    init(tracker: ReceiverLoadTracker, completion: @escaping (CastLoadResult) -> Void) {
      self.tracker = tracker
      self.completion = completion
    }
  }

  var pendingLoad: PendingLoad?

  // What this engine cast: PlayNow replaces the receiver's whole queue, so a reload sends it again.
  var queue: [ReceiverItem] = []

  // Where in `queue` the receiver plays: it names the item, not which copy of one queued twice.
  var playingIndex = -1

  // Bumped by each load: a send result arriving after a newer one (Android hands it over late) is stale.
  var queueGeneration = 0

  // The queue each pending load replaced, by generation: a refused send, or a newer load over it, goes back.
  struct QueueState {
    let server: ReceiverServer
    let items: [ReceiverItem]
    let playingIndex: Int
    let held: Int
  }
  var replaced: [Int: QueueState] = [:]

  // The generation whose queue the engine holds: a refusal gives an older one back.
  var heldGeneration = 0

  // An enqueue's windows still to go. A replay's PlayNow drops windows sent before it, so it resends them and
  // holds those enqueues until settled: a window taken meanwhile waits in `taken`, a refused one's `error` too.
  struct Enqueue {
    var generation: Int
    let binding: String?
    var windows: [[String]]
    var waiting = false
    var taken: [String] = []
    var error: String?
  }
  var enqueues: [Int: Enqueue] = [:]
  var enqueueCount = 0

  // The replays whose PlayNow the channel has not settled: each holds the enqueues asked before it.
  var replays: Set<Int> = []

  // Unsettled loads by generation, with the id holding earlier enqueues: taken, they're void; refused, they go on.
  var loads: [Int: Int] = [:]

  // The receiver sends its bus to the last sender that spoke: after a resume this engine speaks first.
  private var busClaimed = false
  var suspended = false

  // Every message's envelope applies: after a resume the bus is reclaimed only for a playback we cast.
  var reclaimPending = false

  // The play session this engine cast (its load, reload, or its queue going on); it outlives a binding.
  var ownPlaySession: String?

  // After IDLE + FINISHED the receiver fetches the next item before it buffers: the end waits.
  var cancelEndWait: (() -> Void)?

  // The finished play session, kept past a status without media: the next item is ours when it was.
  var finishedPlaySession: String?

  // A failed PlaybackInfo is a connection error, then a NoCompatibleStream playbackerror of the same failure.
  var noCompatibleStreamFollows = false

  struct Published {
    var position = 0.0
    var duration = 0.0
    var paused = true
    var itemId: String?
    var volume: Double?
    var audio = -1
    var subtitle = -1
  }

  private let lock = NSLock()
  private var published = Published()

  init(
    server: ReceiverServer, sessions: CastSessionSource, hub: ReceiverChannelHub,
    deliver: @escaping Delivery, log: @escaping (String) -> Void = { _ in }
  ) {
    self.receiverServer = server
    self.sessions = sessions
    self.hub = hub
    self.deliver = deliver
    self.log = log
  }

  func start() throws {
    onMain()
    // Bound already: binding again would subscribe and ask for a status a second time.
    guard session == nil else { return }
    guard let current = sessions.current, current.isConnected else { throw CastEngineError.noSession }
    guard bind(current) else { throw CastEngineError.noSession }
  }

  // The TV plays on: detaching sends nothing, and never ends the session.
  func shutdown() {
    onMain()
    detach()
  }

  // Forgets the item, keeps the binding.
  func destroy() {
    onMain()
    if let load = pendingLoad, let outcome = load.tracker.supersede() { settleLoad(load, outcome) }
    reload?.cancelTimer()
    reload = nil
    setLoading(isBuffering())
    // What ended is forgotten with the item: its end would come fifteen seconds later.
    endWait(false)
    stopTicking()
    ours = nil
    hasMedia = false
    playSessionId = nil
    chosenAudio = nil
    chosenSubtitle = nil
    position = 0
    itemDuration = 0
    readyToSeekFor = nil
    publishState()
  }

  private func bind(_ session: CastSessionPort) -> Bool {
    self.session = session
    boundSessionId = session.sessionId
    volume = session.volume
    if let status = session.media?.status, status.hasMedia || status.customData != nil { receiverIdentityIsOurs = false }
    let sessionEar = SessionEar(engine: self)
    self.sessionEar = sessionEar
    sessions.listener = sessionEar
    let busEar = BusEar(engine: self)
    self.busEar = busEar
    let subscription = hub.subscribe(namespace: ReceiverProtocol.namespace, listener: busEar)
    // A hub still on a replaced session announces it ready inside subscribe, which loses this binding.
    guard self.session === session else {
      subscription.remove()
      return false
    }
    bus = subscription
    attachMedia(session.media)
    publishState()
    log("bound to session \(boundSessionId ?? "?")")
    return true
  }

  private func attachMedia(_ port: CastMediaPort?) {
    media?.listener = nil
    media = port
    guard let port else {
      mediaEar = nil
      return
    }
    let ear = MediaEar(engine: self, port: port)
    mediaEar = ear
    port.listener = ear
    port.requestStatus()
  }

  private func detach() {
    if let load = pendingLoad, let outcome = load.tracker.supersede() { settleLoad(load, outcome) }
    endWait(false)
    enqueues = [:]
    replays = []
    loads = [:]
    suspended = false
    media?.listener = nil
    media = nil
    mediaEar = nil
    bus?.remove()
    bus = nil
    busEar = nil
    sessions.listener = nil
    sessionEar = nil
    stopTicking()
    reload?.cancelTimer()
    reload = nil
    reclaimPending = false
    // What was reported was reported to this host: the next one starts from nothing.
    reportedPause = nil
    reportedLoading = nil
    readyToSeekFor = nil
    if session != nil { log("detached from session \(boundSessionId ?? "?")") }
    session = nil
    boundSessionId = nil
  }

  // Only the bound session's reports count; an id-less one (ended on Android, or never up) only if ours lost its id.
  private func isBound(_ sessionId: String?) -> Bool {
    guard let bound = session else { return false }
    guard let sessionId else { return bound.sessionId == nil }
    return sessionId == boundSessionId
  }

  // A suspended session keeps the state and the pending load, whose deadline runs on.
  fileprivate func suspendBinding(sessionId: String?) {
    guard isBound(sessionId), session != nil, !suspended else { return }
    suspended = true
    stopTicking()
    setLoading(true)
    log("session \(boundSessionId ?? "?") suspended")
  }

  // A resume hands a new session object under the same id, with a new media client.
  fileprivate func resumeBinding(_ resumed: CastSessionPort) {
    guard session != nil else { return }
    guard resumed.sessionId == boundSessionId else {
      loseBinding(Self.sessionReplacedError)
      return
    }
    suspended = false
    session = resumed
    volume = resumed.volume
    attachMedia(resumed.media)
    publishState()
    log("session \(resumed.sessionId ?? "?") resumed")
  }

  fileprivate func endBinding(sessionId: String?, error: String?) {
    guard isBound(sessionId) else { return }
    loseBinding(error)
  }

  fileprivate func loseBinding(_ error: String?) {
    guard session != nil else { return }
    let sessionId = boundSessionId
    log("binding lost session=\(sessionId ?? "nil") error=\(error ?? "nil")")
    detach()
    bindingListener?.castEngineDidLoseBinding(sessionId: sessionId, error: error)
  }

  fileprivate func onBusReady(sessionId: String) {
    guard session != nil else { return }
    guard sessionId == boundSessionId else {
      loseBinding(Self.sessionReplacedError)
      return
    }
    // A level-less SetVolume reclaims the envelope once a status shows our cast (onStatus).
    reclaimPending = busClaimed
  }

  // VideoLoadConfig carries a URL only, and the receiver plays Jellyfin items.
  func loadVideo(config: VideoLoadConfig, force: Bool) {
    onMain()
    log("refused a URL load")
    delegate?.engine(self, didFailWithError: Self.urlLoadError)
  }

  /// One PlayNow, as JS sends it, settled by the receiver's first event or never sent; a newer load supersedes it.
  func load(server: ReceiverServer, request: ReceiverPlayRequest, completion: @escaping (CastLoadResult) -> Void) {
    onMain()
    guard session?.isConnected == true else {
      completion(.notSent(Self.noSessionError))
      return
    }
    let message: [String: Any]
    do {
      message = try ReceiverProtocol.playNow(server: server, request: request)
    } catch {
      completion(.notSent(String(describing: error)))
      return
    }
    queueGeneration += 1
    let generation = queueGeneration
    replaced[generation] = QueueState(server: self.receiverServer, items: queue, playingIndex: playingIndex, held: heldGeneration)
    heldGeneration = generation
    enqueueCount += 1
    loads[generation] = enqueueCount
    // The enqueues a replay on its way carries end with it: the receiver may take that replay, which holds them.
    if let replay = replays.max() { enqueues = enqueues.filter { $0.key > replay } }
    replays = []
    let receiverRequest = ReceiverProtocol.toReceiverRequest(request)
    self.receiverServer = server
    queue = receiverRequest.items
    playingIndex = receiverRequest.startIndex ?? 0
    reload?.cancelTimer()
    reload = nil
    endWait(false)
    noCompatibleStreamFollows = false
    // The media on the TV now, read at the send: a status of its play session is never this load.
    let load = PendingLoad(tracker: ReceiverLoadTracker(request: request, previousPlaySessionId: ours?.playSessionId), completion: completion)
    let previous = pendingLoad
    // The new load is pending before the old one settles, so loading never blinks off between them.
    pendingLoad = load
    if let previous, let outcome = previous.tracker.supersede() { settleLoad(previous, outcome) }
    load.cancelTimer = deliver(CastEngineConstants.loadTimeoutMs) { [weak self] in
      guard let self, self.pendingLoad === load, let outcome = load.tracker.timeOut() else { return }
      self.settleLoad(load, outcome)
    }
    if pendingLoad === load { setLoading(true) }
    // A handler of the superseded load cast again: this one must not reach the receiver after it.
    guard pendingLoad === load else {
      load.cancelTimer()
      refused(generation)
      return
    }
    sendMessage(
      "PlayNow", message,
      sent: { [weak self] in
        guard let self else { return }
        self.replaced[generation] = nil
        if let hold = self.loads.removeValue(forKey: generation) {
          self.enqueues = self.enqueues.filter { $0.key > hold }
          self.resumeEnqueues()
        }
        self.busClaimed = true
      }
    ) { [weak self] error in
      guard let self else { return }
      self.refused(generation)
      guard self.pendingLoad === load else { return }
      load.cancelTimer()
      self.pendingLoad = nil
      self.setLoading(self.isBuffering())
      load.completion(.notSent(error))
    }
  }

  func reloadCurrentItem() {
    onMain()
    reloadCurrent()
  }

  /// The item again where it is, under `server`: how a quality change applies the envelope's new cap.
  func reloadCurrentItem(server: ReceiverServer) {
    onMain()
    self.receiverServer = server
    reloadCurrent()
  }

  private func reloadCurrent() {
    guard let data = loadedItem() else { return }
    let state = read { $0 }
    playAgain(data, audio: state.audio >= 0 ? state.audio : nil, subtitle: state.subtitle)
  }

  func settleLoad(_ load: PendingLoad, _ outcome: ReceiverLoadOutcome) {
    log("load settled \(outcome.wireName)")
    load.cancelTimer()
    if pendingLoad === load { pendingLoad = nil }
    setLoading(isBuffering())
    load.completion(.settled(outcome))
  }

  func play() {
    onMain()
    if let stopped = stoppedItem() {
      intendedPlayState = true
      playStopped(stopped)
      return
    }
    guard let media else { return }
    intendedPlayState = true
    media.play()
  }

  // A stop from the TV leaves an idle status with media and nothing to resume: play the item again.
  private func playStopped(_ data: ReceiverCustomData) {
    if idleReason == Reason.finished { position = 0 }
    // Played again: what ended is not the end.
    endWait(false)
    let state = read { $0 }
    playAgain(data, audio: state.audio >= 0 ? state.audio : nil, subtitle: state.subtitle)
  }

  func pause() {
    onMain()
    guard let media else { return }
    intendedPlayState = false
    media.pause()
  }

  func seekTo(position: Double, exact: Bool) {
    onMain()
    seek(position)
  }

  func seekBy(offset: Double) {
    onMain()
    seek(position + offset)
  }

  // System requests (lock screen, Control Center) go to the host, which seeks like every other seek.
  func requestSeek(to position: Double) {
    delegate?.engine(self, requestsSeekTo: position)
  }

  func requestSeek(by offset: Double) {
    delegate?.engine(self, requestsSeekBy: offset)
  }

  func requestPlaying(_ playing: Bool) {
    delegate?.engine(self, requestsPlaying: playing)
  }

  func seek(_ seconds: Double) {
    // A load on its way replaces the item: a seek would reach the old one.
    guard pendingLoad == nil, let port = media else { return }
    let data = ours
    // Nothing loaded, stopped, or live: a Seek by reload would restart a stopped item.
    guard hasMedia, playerState != State.idle, data?.canSeek != false else { return }
    let target = itemDuration > 0 ? min(max(seconds, 0), itemDuration) : max(seconds, 0)
    guard let data, data.canClientSeek == false else {
      log("seek \(target) path=media")
      port.seek(to: target) { [weak self] succeeded in
        guard let self, !succeeded else { return }
        self.delegate?.engine(self, didUpdateProgress: self.position, duration: self.itemDuration, cacheSeconds: 0)
      }
      return
    }
    // The receiver cannot seek in this stream (transcoded music, live TV): Seek reloads it there.
    log("seek \(target) path=bus")
    startReload(target: target, data: data) { failed in self.send("Seek", ["position": target], failed: failed) }
  }

  func setSpeed(speed: Double) {}

  // The receiver announces no PLAYBACK_RATE.
  func getSpeed() -> Double { 1 }

  func setMute(_ muted: Bool) {
    onMain()
    session?.setMute(muted)
  }

  func isPaused() -> Bool { read { $0.paused } }

  func getCurrentPosition() -> Double { read { $0.position } }

  func getDuration() -> Double { read { $0.duration } }

  func setNowPlayingMetadata(_ metadata: [String: String], artworkHeaders: [String: String]?) {}
  func setSkipIntervals(forward: Double, backward: Double) {}

  // MARK: - Tracks: the ids are Jellyfin MediaStream indexes, the menus come from JS

  func getSubtitleTracks(completion: @escaping ([[String: Any]]) -> Void) { completion([]) }

  func setSubtitleTrack(_ trackId: Int) {
    onMain()
    selectSubtitle(trackId)
  }

  func disableSubtitles() {
    onMain()
    selectSubtitle(-1)
  }

  func getCurrentSubtitleTrack(completion: @escaping (Int) -> Void) { completion(read { $0.subtitle }) }

  // No receiver command takes a URL.
  func addSubtitleFile(url: String, select: Bool) {}

  func getAudioTracks(completion: @escaping ([[String: Any]]) -> Void) { completion([]) }

  func setAudioTrack(_ trackId: Int) {
    onMain()
    guard let data = loadedItem() else { return }
    let previous = chosenAudio
    chosenAudio = trackId
    publishState()
    let undo = { [weak self] in
      guard let self, self.chosenAudio == trackId else { return }
      self.chosenAudio = previous
    }
    // The receiver always reloads for an audio change, under a new play session.
    startReload(target: position, data: data, undo: undo) { failed in
      self.send("SetAudioStreamIndex", ["index": trackId], failed: failed)
    }
  }

  func getCurrentAudioTrack(completion: @escaping (Int) -> Void) { completion(read { $0.audio }) }

  private func selectSubtitle(_ index: Int) {
    guard let data = loadedItem() else { return }
    let previous = chosenSubtitle
    chosenSubtitle = index
    publishState()
    let undo = { [weak self] in
      guard let self, self.chosenSubtitle == index else { return }
      self.chosenSubtitle = previous
    }
    if index >= 0, media?.status?.hasTextTracks != true {
      // No text track loaded, or no status: the receiver would show nothing, so play again with it.
      let audio = read { $0.audio }
      playAgain(data, audio: audio >= 0 ? audio : nil, subtitle: index, undo: undo)
      return
    }
    send("SetSubtitleStreamIndex", ["index": index]) { [weak self] error in
      guard let self else { return }
      undo()
      self.publishState()
      self.delegate?.engine(self, didFailWithError: error)
    }
  }

  // Local-only processing: the receiver has no such controls.
  func setAudioDelay(_ seconds: Double) {}
  func setVolumeBoost(_ percent: Int) {}
  func setDialogueBoost(_ enabled: Bool) {}
  func setMonoDownmix(_ enabled: Bool) {}

  // MARK: - Sending, never logged: every message carries the access token

  var reportFailure: (String) -> Void {
    { [weak self] error in
      guard let self else { return }
      self.delegate?.engine(self, didFailWithError: error)
    }
  }

  func send(_ command: String, _ options: [String: Any], failed: @escaping (String) -> Void = { _ in }) {
    sendMessage(command, ReceiverProtocol.message(command: command, server: receiverServer, options: options), failed: failed)
  }

  func sendMessage(
    _ command: String, _ message: [String: Any], sent: @escaping () -> Void = {}, failed: @escaping (String) -> Void = { _ in }
  ) {
    guard
      let data = try? JSONSerialization.data(withJSONObject: message, options: [.sortedKeys, .withoutEscapingSlashes]),
      let text = String(data: data, encoding: .utf8)
    else {
      log("\(command) could not be encoded")
      return
    }
    log("send \(command)")
    hub.send(namespace: ReceiverProtocol.namespace, text: text) { [weak self] error in
      guard let error else {
        sent()
        return
      }
      self?.log("\(command) not sent: \(error)")
      failed(error)
    }
  }

  // Our loaded, unstopped item, which receiver commands need. A pending load would make them hit the old one.
  func loadedItem() -> ReceiverCustomData? {
    guard hasMedia, playerState != State.idle, pendingLoad == nil, let data = ours, data.itemId != nil else { return nil }
    return data
  }

  // Our item, stopped with its media still in the status, and nothing on its way to replace it.
  private func stoppedItem() -> ReceiverCustomData? {
    guard hasMedia, playerState == State.idle, idleReason != Reason.interrupted, !awaitingReceiver(), !nextItemComing(),
      let data = ours, data.itemId != nil
    else { return nil }
    return data
  }

  func publishState() {
    let data = ours
    let update = Published(
      position: position,
      duration: itemDuration,
      paused: playerState == State.paused || playerState == State.idle || playerState == State.unknown,
      itemId: data?.itemId,
      volume: volume,
      audio: data == nil ? -1 : chosenAudio ?? data?.audioStreamIndex ?? -1,
      subtitle: data == nil ? -1 : chosenSubtitle ?? data?.subtitleStreamIndex ?? -1
    )
    lock.lock()
    published = update
    lock.unlock()
  }

  func read<T>(_ value: (Published) -> T) -> T {
    lock.lock()
    defer { lock.unlock() }
    return value(published)
  }

  func onMain() {
    #if DEBUG
      dispatchPrecondition(condition: .onQueue(.main))
    #endif
  }

  // CastMapping's names for the player state and the idle reason.
  enum State {
    static let playing = "playing"
    static let paused = "paused"
    static let buffering = "buffering"
    static let loading = "loading"
    static let idle = "idle"
    static let unknown = "unknown"
  }

  enum Reason {
    static let error = "error"
    static let interrupted = "interrupted"
    static let finished = "finished"
  }
}

// A listener per media client: a status the replaced client still had queued must not count.
private final class MediaEar: CastMediaListener {
  private weak var engine: CastEngine?
  private weak var port: CastMediaPort?

  init(engine: CastEngine, port: CastMediaPort) {
    self.engine = engine
    self.port = port
  }

  func castMediaDidUpdateStatus() {
    guard let port else { return }
    engine?.onStatus(from: port)
  }
}

private final class BusEar: ReceiverBusListener {
  private weak var engine: CastEngine?

  init(engine: CastEngine) { self.engine = engine }

  func receiverBusDidReceive(_ raw: String) { engine?.onBusMessage(ReceiverProtocol.parseMessage(raw)) }
  func receiverBusDidBecomeReady(sessionId: String) { engine?.onBusReady(sessionId: sessionId) }

  // The session listener ends the binding, with the SDK's reason: the hub's end carries none.
  func receiverBusDidLose(sessionId: String?, ended: Bool) {
    if !ended { engine?.suspendBinding(sessionId: sessionId) }
  }
}

private final class SessionEar: CastSessionListener {
  private weak var engine: CastEngine?

  init(engine: CastEngine) { self.engine = engine }

  func castSessionDidSuspend(sessionId: String?) { engine?.suspendBinding(sessionId: sessionId) }
  func castSessionDidResume(_ session: CastSessionPort) { engine?.resumeBinding(session) }
  func castSessionDidEnd(sessionId: String?, error: String?) { engine?.endBinding(sessionId: sessionId, error: error) }
  func castSessionDidReceiveVolume(_ volume: Double, muted: Bool) { engine?.onVolume(volume) }
}
