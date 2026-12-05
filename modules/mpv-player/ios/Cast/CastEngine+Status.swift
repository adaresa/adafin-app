import Foundation

// What the receiver reports (media status, bus messages, volume) and the reloads it settles.
extension CastEngine {
  func onStatus(from port: CastMediaPort) {
    guard port === media else { return }
    guard let status = port.status, status.hasMedia else {
      let finished = port.status?.playerState == State.idle && port.status?.idleReason == Reason.finished
      if finished, !(playerState == State.idle && idleReason == Reason.finished) { endWait(true) }
      clearMedia(port.status?.playerState ?? State.idle)
      idleReason = port.status?.idleReason
      return
    }
    let data = status.customData.map(ReceiverProtocol.parseCustomData)
    // The receiver moved to another item: a reload of the old one would never settle.
    if let pending = reload, let itemId = data?.itemId, itemId != pending.itemId {
      settleReload(pending, .superseded, recompute: false)
    }
    // Until a load settles, its start is the place. A new play session after an end is the queue going on.
    let wentOn = cancelEndWait != nil && data?.playSessionId != nil && data?.playSessionId != playSessionId
    if pendingLoad == nil { followQueue(data?.itemId, wentOn: wentOn) }
    // Settled at the end, once this status is the engine's: the host acts on the result from it.
    let load = pendingLoad
    let loadOutcome = load?.tracker.onMediaStatus(customData: data, playerState: status.playerState)
    var reloadOutcome: ReceiverLoadOutcome?
    if let pending = reload, let outcome = pending.tracker.onMediaStatus(customData: data, playerState: status.playerState) {
      reloadOutcome = outcome
      settleReload(pending, outcome, recompute: false)
    }
    if let playSession = data?.playSessionId {
      var ownLoad = false
      if case .loaded? = loadOutcome { ownLoad = true }
      if case .loaded? = reloadOutcome { ownLoad = true }
      let ownQueueWentOn = wentOn && ownPlaySession != nil && finishedPlaySession == ownPlaySession
        && queue.indices.contains(playingIndex) && queue[playingIndex].id == data?.itemId
      if ownLoad || ownQueueWentOn { ownPlaySession = playSession }
    }
    let newPlaySession = data?.playSessionId != playSessionId
    if newPlaySession {
      playSessionId = data?.playSessionId
      chosenAudio = nil
      chosenSubtitle = nil
      // The next item: what ended was not the end.
      if data?.playSessionId != nil { endWait(false) }
    }
    ours = data
    hasMedia = true
    itemDuration = Self.duration(of: data, streamDuration: status.streamDuration)
    if !holdsPosition(status.playerState) { position = currentPosition(of: status, port: port, data: data) }
    if newPlaySession || status.playerState != playerState {
      let canClientSeek = data?.canClientSeek.map { "\($0)" } ?? "nil"
      log("status \(status.playerState) playSession=\(data?.playSessionId ?? "nil") playMethod=\(data?.playMethod ?? "nil") canClientSeek=\(canClientSeek)")
    }
    reportState(status.playerState, reason: status.idleReason, data: data)
    // A load on its way carries the envelope of its own server: the reclaim waits for it to settle.
    if reclaimPending, pendingLoad == nil, let playSession = data?.playSessionId, playSession == ownPlaySession {
      reclaimPending = false
      let binding = boundSessionId
      // Not taken: nothing was reclaimed, and the next status of that playback tries again.
      send("SetVolume", [:]) { [weak self] _ in
        guard let self, self.session != nil, self.boundSessionId == binding else { return }
        self.reclaimPending = true
      }
    }
    publishState()
    delegate?.engine(self, didUpdateProgress: position, duration: itemDuration, cacheSeconds: 0)
    if cancelTick == nil { scheduleTick() }
    if let load, let loadOutcome { settleLoad(load, loadOutcome) }
  }

  // The position holds through a reload and on idle: Android reports 0 once stopped, and an interrupting
  // status carries the old customData with the new stream's time.
  private func holdsPosition(_ state: String) -> Bool { reload != nil || state == State.idle }

  private func scheduleTick() {
    cancelTick = deliver(CastEngineConstants.progressIntervalMs) { [weak self] in
      self?.cancelTick = nil
      self?.tick()
    }
  }

  // No progress listener on iOS: the engine reads the media channel every second while it has media.
  private func tick() {
    guard hasMedia, let port = media, let status = port.status, status.hasMedia else { return }
    if !holdsPosition(playerState) { position = currentPosition(of: status, port: port, data: ours) }
    publishState()
    delegate?.engine(self, didUpdateProgress: position, duration: itemDuration, cacheSeconds: 0)
    scheduleTick()
  }

  func stopTicking() {
    cancelTick?()
    cancelTick = nil
  }

  // The SDK extrapolates the approximate position while playing only: otherwise the status has it.
  private func currentPosition(of status: CastMediaSnapshot, port: CastMediaPort, data: ReceiverCustomData?) -> Double {
    let currentTime = status.playerState == State.playing ? port.approximatePosition : status.streamPosition
    return ReceiverProtocol.positionInItem(currentTime: currentTime, customData: data ?? ReceiverCustomData())
  }

  func onBusMessage(_ message: ReceiverMessage) {
    if let state = Self.playState(of: message) {
      if let value = state["AudioStreamIndex"] { chosenAudio = (value as? NSNumber)?.intValue }
      if let value = state["SubtitleStreamIndex"] { chosenSubtitle = (value as? NSNumber)?.intValue }
      publishState()
    }
    guard let error = ReceiverProtocol.loadErrorOf(message) else { return }
    if let load = pendingLoad, let outcome = load.tracker.onMessage(message) {
      noCompatibleStreamFollows = error == .playbackInfoFailed
      settleLoad(load, outcome)
      return
    }
    if let pending = reload, let outcome = pending.tracker.onMessage(message) {
      noCompatibleStreamFollows = error == .playbackInfoFailed
      settleReload(pending, outcome, recompute: true)
      return
    }
    if noCompatibleStreamFollows, error == .playbackFailed {
      noCompatibleStreamFollows = false
      // Only a NoCompatibleStream is that failure's: another playbackerror is a failure of its own.
      if case .parsed(let json) = message, json["message"] as? String == Self.noCompatibleStream { return }
    }
    noCompatibleStreamFollows = error == .playbackInfoFailed
    delegate?.engine(self, didFailWithError: error.rawValue)
  }

  func onVolume(_ volume: Double) {
    self.volume = volume
    publishState()
  }

  private func clearMedia(_ state: String) {
    hasMedia = false
    ours = nil
    playerState = state
    playSessionId = nil
    chosenAudio = nil
    chosenSubtitle = nil
    stopTicking()
    setPause(true)
    setLoading(awaitingReceiver())
    publishState()
  }

  private func reportState(_ state: String, reason: String, data: ReceiverCustomData?) {
    let wasError = playerState == State.idle && idleReason == Reason.error
    let wasFinished = playerState == State.idle && idleReason == Reason.finished
    playerState = state
    idleReason = reason
    switch state {
    case State.playing:
      intendedPlayState = true
      setPause(false)
      setLoading(awaitingReceiver())
    case State.paused:
      intendedPlayState = false
      setPause(true)
      setLoading(awaitingReceiver())
    case State.buffering, State.loading:
      setLoading(true)
    case State.idle:
      setPause(true)
      if reason == Reason.error, !wasError { delegate?.engine(self, didFailWithError: Self.playbackError) }
      if reason == Reason.finished, !wasFinished { endWait(true) }
      // A stream change for the same item: a new play session follows. Any other idle is a stop.
      setLoading(reason == Reason.interrupted || awaitingReceiver())
    default:
      break
    }
    if data?.canSeek == true, let playSession = data?.playSessionId, playSession != readyToSeekFor {
      readyToSeekFor = playSession
      delegate?.engine(self, didBecomeReadyToSeek: true)
    }
  }

  func awaitingReceiver() -> Bool { reload != nil || pendingLoad != nil || suspended }

  func isBuffering() -> Bool { playerState == State.buffering || playerState == State.loading || awaitingReceiver() }

  /// Arms the wait for the next item, or cancels it.
  func endWait(_ armed: Bool) {
    cancelEndWait?()
    cancelEndWait = nil
    guard armed else { return }
    finishedPlaySession = playSessionId
    log("idle finished, waiting for the next item")
    cancelEndWait = deliver(CastEngineConstants.nextItemWaitMs) { [weak self] in
      guard let self else { return }
      self.cancelEndWait = nil
      self.delegate?.engineDidReachEnd(self)
    }
  }

  private func setPause(_ paused: Bool) {
    guard paused != reportedPause else { return }
    reportedPause = paused
    delegate?.engine(self, didChangePause: paused)
  }

  func setLoading(_ loading: Bool) {
    guard loading != reportedLoading else { return }
    reportedLoading = loading
    delegate?.engine(self, didChangeLoading: loading)
  }

  func startReload(
    target: Double, data: ReceiverCustomData, undo: @escaping () -> Void = {}, send: (@escaping (String) -> Void) -> Void
  ) {
    let previous = reload
    previous?.cancelTimer()
    // A reload the receiver has not answered: when this one fails, what that one chose goes too.
    let undoAll: () -> Void = previous.map { previous in { undo(); previous.undo() } } ?? undo
    let tracker = ReceiverLoadTracker(request: ReceiverPlayRequest(items: [ReceiverItem(id: data.itemId)]), previousPlaySessionId: data.playSessionId)
    let cancelTimer = deliver(CastEngineConstants.loadTimeoutMs) { [weak self] in
      guard let self, let pending = self.reload, pending.tracker === tracker, let outcome = tracker.timeOut() else { return }
      self.settleReload(pending, outcome, recompute: true)
    }
    reload = Reload(tracker: tracker, cancelTimer: cancelTimer, undo: undoAll, itemId: data.itemId)
    position = target
    setLoading(true)
    publishState()
    delegate?.engine(self, didUpdateProgress: position, duration: itemDuration, cacheSeconds: 0)
    send { [weak self] error in
      // Never sent: nothing will reload, so the position goes back to what the receiver reports.
      guard let self, let pending = self.reload, pending.tracker === tracker else { return }
      pending.cancelTimer()
      self.reload = nil
      pending.undo()
      self.publishState()
      self.delegate?.engine(self, didFailWithError: error)
      self.recomputePosition()
    }
  }

  private func settleReload(_ pending: Reload, _ outcome: ReceiverLoadOutcome, recompute: Bool) {
    log("reload settled \(outcome.wireName)")
    pending.cancelTimer()
    reload = nil
    // Nothing reloaded on a failure or a timeout: the tracks go back to what the receiver plays.
    switch outcome {
    case .failed(let error, _):
      pending.undo()
      publishState()
      delegate?.engine(self, didFailWithError: error.rawValue)
    case .timedOut:
      pending.undo()
      publishState()
      delegate?.engine(self, didFailWithError: outcome.wireName)
    case .loaded, .superseded: break
    }
    if recompute { recomputePosition() }
  }

  // Outside a status: the last one's formula with the channel's estimate. Stopped, the SDK reports 0: it stays.
  private func recomputePosition() {
    guard hasMedia, playerState != State.idle, let port = media, let status = port.status else {
      setLoading(isBuffering())
      return
    }
    position = currentPosition(of: status, port: port, data: ours)
    setLoading(isBuffering())
    publishState()
    delegate?.engine(self, didUpdateProgress: position, duration: itemDuration, cacheSeconds: 0)
  }

  private static func duration(of data: ReceiverCustomData?, streamDuration: TimeInterval) -> Double {
    if let ticks = data?.runtimeTicks, ticks > 0 { return Double(ticks) / ReceiverProtocol.ticksPerSecond }
    if streamDuration.isFinite, streamDuration > 0 { return streamDuration }
    return 0
  }

  // The reporting messages carry data.PlayState, as an object or as the JSON text of one.
  private static func playState(of message: ReceiverMessage) -> [String: Any]? {
    guard case .parsed(let json) = message else { return nil }
    let data: [String: Any]?
    if let object = json["data"] as? [String: Any] {
      data = object
    } else if let text = json["data"] as? String {
      data = (try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? [String: Any]
    } else {
      data = nil
    }
    return data?["PlayState"] as? [String: Any]
  }
}
