import Foundation

// The queue face: what the engine cast, sent again on a replay, and enqueues sent a window at a time.
extension CastEngine {
  // Never sent: the receiver keeps its queue and server. A newer load sent over this one goes back to what
  // this one replaced; the enqueues it held go on under the current generation.
  func refused(_ generation: Int) {
    loads[generation] = nil
    guard let previous = replaced.removeValue(forKey: generation) else { return }
    for (newer, state) in replaced where state.held == generation { replaced[newer] = previous }
    if heldGeneration == generation {
      receiverServer = previous.server
      queue = previous.items
      playingIndex = previous.playingIndex
      heldGeneration = previous.held
      for id in enqueues.keys { enqueues[id]?.generation = queueGeneration }
    }
    resumeEnqueues()
  }

  // PlayNow replaces the receiver's queue: ours goes again from the playing item in one message's window,
  // or that item alone when the queue is someone else's.
  func playAgain(_ data: ReceiverCustomData, audio: Int?, subtitle: Int?, undo: @escaping () -> Void = {}) {
    let index = queue.indices.contains(playingIndex) && queue[playingIndex].id == data.itemId
      ? playingIndex : queue.firstIndex { $0.id == data.itemId }
    // This PlayNow drops earlier enqueue windows: they go again after the queue, unless a pending load holds them.
    let unsent = index == nil ? [] : enqueues.keys.sorted().filter { !isHeldByALoad($0) }.flatMap { id in
      enqueues[id].map { $0.taken + $0.windows.joined() } ?? []
    }
    let items = index == nil ? [ReceiverItem(id: data.itemId)] : queue + unsent.map { ReceiverItem(id: $0) }
    let window = ReceiverProtocol.queueWindow(items, selectedIndex: index ?? 0, maxItems: CastEngineConstants.maxQueueItems)
    // A start offset the receiver reported can put the position past what ticks hold.
    guard let startPositionTicks = Int64(exactly: (position * ReceiverProtocol.ticksPerSecond).rounded()) else {
      undo()
      publishState()
      delegate?.engine(self, didFailWithError: Self.positionError)
      return
    }
    let request = ReceiverPlayRequest(
      items: window.items,
      startIndex: window.startIndex > 0 ? window.startIndex : nil,
      startPositionTicks: startPositionTicks,
      mediaSourceId: data.mediaSourceId,
      audioStreamIndex: audio,
      subtitleStreamIndex: subtitle,
      liveStreamId: data.liveStreamId
    )
    guard let message = try? ReceiverProtocol.playNow(server: receiverServer, request: request) else { return }
    // Once taken, the window is the receiver's whole queue; the items after it go a window at a time.
    let generation = queueGeneration
    let tail = index.map { Array(items.dropFirst($0 - window.startIndex + window.items.count)).compactMap(\.id) } ?? []
    // Until the channel settles this PlayNow, it holds the enqueues on their way, their windows being its own.
    enqueueCount += 1
    let replay = enqueueCount
    if index != nil { replays.insert(replay) }
    startReload(target: position, data: data, undo: undo) { failed in
      self.sendMessage(
        "PlayNow", message,
        sent: { [weak self] in
          guard let self, index != nil, generation == self.queueGeneration, self.replays.contains(replay) else { return }
          // Taken: the queue is this window, older replays are past, earlier enqueues go in its tail.
          self.replays = self.replays.filter { $0 > replay }
          self.enqueues = self.enqueues.filter { $0.key > replay }
          self.queue = window.items
          self.playingIndex = window.startIndex
          self.enqueues[replay] = Enqueue(generation: generation, binding: self.boundSessionId, windows: Self.windows(of: tail), waiting: true)
          self.resumeEnqueues()
        },
        failed: { [weak self] error in
          // Refused: the receiver keeps the windows taken before it, and the enqueues go on.
          if self?.replays.remove(replay) != nil { self?.resumeEnqueues() }
          failed(error)
        }
      )
    }
  }

  // The receiver announces no QUEUE_NEXT: the bus carries these.
  func skipToNext() {
    onMain()
    if loadedItem() != nil { send("NextTrack", [:], failed: reportFailure) }
  }

  // The receiver never restarts its item: past the threshold the engine seeks to 0 instead.
  func skipToPrevious() {
    onMain()
    guard let data = loadedItem() else { return }
    if position > PlayerConstants.chapterRestartThreshold, data.canSeek != false {
      seek(0)
    } else {
      send("PreviousTrack", [:], failed: reportFailure)
    }
  }

  // A Cast message holds 64 KB: the items go a window at a time, once the windows asked before them went.
  func enqueue(itemIds: [String]) {
    onMain()
    guard session != nil else { return }
    enqueueCount += 1
    enqueues[enqueueCount] = Enqueue(generation: queueGeneration, binding: boundSessionId, windows: Self.windows(of: itemIds), waiting: true)
    resumeEnqueues()
  }

  private static func windows(of itemIds: [String]) -> [[String]] {
    stride(from: 0, to: itemIds.count, by: CastEngineConstants.maxQueueItems).map { start in
      Array(itemIds[start..<min(start + CastEngineConstants.maxQueueItems, itemIds.count)])
    }
  }

  // Each window goes once the channel took the one before, keeping the receiver's order; a refusal or the
  // binding's end ends the enqueue. A pending replay or load holds a taken window until it settles.
  private func sendWindow(_ id: Int) {
    guard let window = enqueues[id]?.windows.first else {
      enqueues[id] = nil
      resumeEnqueues()
      return
    }
    sendMessage(
      "PlayLast", ReceiverProtocol.playLast(server: receiverServer, itemIds: window),
      sent: { [weak self] in
        guard let self, var entry = self.enqueues[id] else { return }
        guard self.isCurrent(entry) || self.isHeld(id) else {
          self.enqueues[id] = nil
          self.resumeEnqueues()
          return
        }
        entry.windows.removeFirst()
        if self.isHeld(id) {
          entry.waiting = true
          entry.taken = window
          self.enqueues[id] = entry
          return
        }
        self.enqueues[id] = entry
        self.queue += window.map { ReceiverItem(id: $0) }
        self.sendWindow(id)
      },
      failed: { [weak self] error in
        // Ended meanwhile: a taken replay sent it again, or a load or the binding's end dropped what it was for.
        guard let self, var entry = self.enqueues[id] else { return }
        if self.isHeld(id) {
          // The replay or load settles it: taken, the window went again or was replaced; refused, it fails.
          entry.error = error
          entry.waiting = true
          self.enqueues[id] = entry
          return
        }
        self.enqueues[id] = nil
        self.reportFailure(error)
        self.resumeEnqueues()
      }
    )
  }

  // One enqueue at a time, in order: the first goes once nothing holds it, after a pending replay's tail.
  func resumeEnqueues() {
    for id in enqueues.keys.sorted() {
      guard var entry = enqueues[id] else { continue }
      guard entry.waiting, !isHeld(id), !replays.contains(where: { $0 < id }) else { return }
      guard entry.error == nil, isCurrent(entry) else {
        enqueues[id] = nil
        if let error = entry.error { reportFailure(error) }
        continue
      }
      queue += entry.taken.map { ReceiverItem(id: $0) }
      entry.waiting = false
      entry.taken = []
      enqueues[id] = entry
      sendWindow(id)
      return
    }
  }

  private func isHeld(_ id: Int) -> Bool { replays.contains { $0 > id } || isHeldByALoad(id) }

  private func isHeldByALoad(_ id: Int) -> Bool { loads.values.contains { $0 > id } }

  private func isCurrent(_ entry: Enqueue) -> Bool {
    entry.generation == queueGeneration && session != nil && boundSessionId == entry.binding
  }

  var currentItemId: String? { read { $0.itemId } }

  var targetVolume: Double? { read { $0.volume } }

  func setTargetVolume(_ level: Double) {
    onMain()
    session?.setVolume(min(max(level, 0), 1))
  }

  // The receiver fetches our queue's next item while the end waits: Play then would race it.
  func nextItemComing() -> Bool { cancelEndWait != nil && playingIndex >= 0 && playingIndex < queue.count - 1 }

  // The receiver names the item, not the copy: here, then next (first after an end), then previous, then first.
  func followQueue(_ itemId: String?, wentOn: Bool) {
    guard let itemId else { return }
    let order = wentOn ? [playingIndex + 1, playingIndex, playingIndex - 1] : [playingIndex, playingIndex + 1, playingIndex - 1]
    let near = order.first { queue.indices.contains($0) && queue[$0].id == itemId }
    playingIndex = near ?? queue.firstIndex { $0.id == itemId } ?? -1
  }
}
