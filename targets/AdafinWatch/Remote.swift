import Observation
import SwiftUI
import WatchKit

/// Follows what plays on the TV and sends it what is pressed.
@MainActor @Observable
final class Remote {
  enum Screen: Equatable {
    /// Nothing is known yet: the first answer is on its way.
    case starting
    case signedOut
    case unreachable
    case nothing
    case playing
  }

  enum Notice {
    /// The last press didn't get there.
    case failed
    case louder
    case quieter
  }

  private(set) var screen = Screen.starting
  private(set) var snapshot: Snapshot?
  private(set) var account: Account?
  /// Shown for a moment.
  private(set) var notice: Notice?

  /// While something plays, and while waiting for something to.
  private static let playingInterval = Duration.seconds(2)
  private static let idleInterval = Duration.seconds(4)
  /// Between two episodes a player reports nothing.
  private static let betweenSeconds = 10.0
  /// Quick presses are one seek: each makes the player buffer.
  private static let seekSettle = Duration.milliseconds(300)
  /// One missed answer is a wrist out of reach for a moment.
  private static let missesAllowed = 2
  private static let learnAgain = Duration.seconds(15)

  private var link: PhoneLink?
  private var misses = 0
  private var refusal = Refusal()
  private var extras: [String: Extras] = [:]
  private var seeking: Task<Void, Never>?
  private var noticing: Task<Void, Never>?
  private var volumeSteps = 0
  private var changingVolume = false

  private struct Extras {
    var segments: [Segment]?
    var hasNext: Bool?
  }

  func start() {
    #if targetEnvironment(simulator)
      // Tests sign in without an iPhone.
      if let json = ProcessInfo.processInfo.environment["ADAFIN_WATCH_ACCOUNT"] {
        use(Account(json: json))
        return
      }
    #endif
    guard link == nil else { return }
    link = PhoneLink { [weak self] in self?.use($0) }
  }

  private func use(_ handed: Account?) {
    let new = refusal.accept(handed)
    guard new != account || screen == .starting || screen == .signedOut else { return }
    let sameSession = new?.server == account?.server && new?.token == account?.token
    account = new
    guard new != nil else { return show(.signedOut) }
    if sameSession && snapshot != nil { return }
    misses = 0
    show(.starting)
  }

  private func show(_ screen: Screen) {
    if screen != .playing { snapshot = nil }
    self.screen = screen
  }

  /// The app came to the front again: what was refused then may be right now.
  func appeared() {
    refusal.forget()
  }

  // MARK: What plays

  /// Runs while the app is on the wrist's screen.
  func follow() async {
    while !Task.isCancelled {
      await refresh()
      try? await Task.sleep(for: screen == .playing ? Self.playingInterval : Self.idleInterval)
    }
  }

  func refresh() async {
    guard let account else {
      // The iPhone may have been away, or slow to wake.
      if screen == .signedOut { link?.ask() }
      return
    }
    do {
      let sessions = try await Server(account: account).sessions()
      guard account == self.account else { return }
      misses = 0
      read(sessions, account: account)
    } catch is CancellationError {
      return
    } catch Server.Failure.signedOut {
      guard account == self.account else { return }
      refusal.refuse(account)
      self.account = nil
      show(.signedOut)
      link?.ask()
    } catch {
      guard account == self.account else { return }
      misses += 1
      if misses >= Self.missesAllowed { show(.unreachable) }
    }
  }

  private func read(_ sessions: [Session], account: Account) {
    let now = Date()
    let picked = pickSession(sessions, account: account, current: snapshot?.session.id)
    if let shown = snapshot, picked?.id != shown.session.id,
      sessions.contains(where: { $0.id == shown.session.id })
    {
      // Its next episode is on its way: another device doesn't take its place.
      let since = shown.betweenSince ?? now
      if now.timeIntervalSince(since) < Self.betweenSeconds {
        if shown.betweenSince == nil {
          snapshot = Snapshot(session: shown.session, at: now, betweenSince: now)
        }
        return
      }
    }
    guard let picked else { return show(.nothing) }
    snapshot = snapshot?.updated(with: picked, at: now) ?? Snapshot(session: picked, at: now)
    screen = .playing
    learn(about: picked)
  }

  /// What can be skipped, and whether an episode follows: once for each video.
  private func learn(about session: Session) {
    guard let account, let item = session.item, extras[item.id] == nil else { return }
    extras = [item.id: Extras()]
    let server = Server(account: account)
    Task {
      async let segments = server.segments(of: item.id)
      let series = session.hasEpisodes ? item.seriesId : nil
      var hasNext = false
      if let series { hasNext = (try? await server.hasNextEpisode(after: item.id, of: series)) ?? true }
      let found = try? await segments
      guard extras[item.id] != nil else { return }
      extras[item.id] = Extras(segments: found, hasNext: hasNext)
      guard found == nil else { return }
      // The next answer after this asks again.
      try? await Task.sleep(for: Self.learnAgain)
      if extras[item.id]?.segments == nil { extras[item.id] = nil }
    }
  }

  func offer(at now: Date) -> Offer? {
    guard let snapshot, snapshot.betweenSince == nil, snapshot.session.canSeek, let account,
      let item = snapshot.session.item, let extras = extras[item.id]
    else { return nil }
    return AdafinWatch.offer(
      at: snapshot.position(at: now), duration: snapshot.duration,
      segments: extras.segments ?? [], neverSkip: account.neverSkip ?? [],
      hasNext: (extras.hasNext ?? false) && account.offersNext != false)
  }

  // MARK: What is pressed

  func playPause() {
    guard var shown = snapshot, shown.betweenSince == nil else { return }
    let now = Date()
    let paused = shown.isPaused(at: now)
    shown.position = .init(value: shown.position(at: now), at: now)
    shown.paused = .init(value: !paused, at: now)
    snapshot = shown
    WKInterfaceDevice.current().play(.click)
    // Not PlayPause: pressed twice in a hurry, it must end where it shows.
    send { try await $0.playstate(paused ? "Unpause" : "Pause", on: $1) }
  }

  func move(by seconds: Int) {
    guard let snapshot else { return }
    seek(to: snapshot.position(at: Date()) + Double(seconds))
  }

  func take(_ offer: Offer) {
    switch offer {
    case .skip(_, let target): seek(to: target)
    case .nextEpisode:
      // A seek still waiting was meant for the video that goes.
      seeking?.cancel()
      WKInterfaceDevice.current().play(.click)
      send { try await $0.playstate("NextTrack", on: $1) }
    }
  }

  private func seek(to seconds: Double) {
    guard var shown = snapshot, shown.betweenSince == nil else { return }
    let target = min(max(0, seconds), shown.duration > 0 ? shown.duration : .infinity)
    shown.position = .init(value: target, at: Date())
    snapshot = shown
    WKInterfaceDevice.current().play(.click)
    let item = shown.session.item?.id
    seeking?.cancel()
    seeking = Task {
      try? await Task.sleep(for: Self.seekSettle)
      guard !Task.isCancelled, snapshot?.session.item?.id == item,
        snapshot?.session.id == shown.session.id
      else { return }
      send { try await $0.playstate("Seek", on: $1, seekTo: target) }
    }
  }

  /// The crown turns faster than a TV takes steps: they go one after another, and no more than a few wait.
  func changeVolume(by steps: Int) {
    say(steps > 0 ? .louder : .quieter, for: .seconds(1.5))
    volumeSteps = min(max(volumeSteps + steps, -4), 4)
    guard !changingVolume, volumeSteps != 0 else { return }
    changingVolume = true
    Task {
      defer { changingVolume = false }
      while volumeSteps != 0 {
        let up = volumeSteps > 0
        volumeSteps -= up ? 1 : -1
        guard await deliver({ try await $0.command(up ? "VolumeUp" : "VolumeDown", on: $1) }) else {
          volumeSteps = 0
          return
        }
      }
    }
  }

  private func send(_ run: @escaping (Server, String) async throws -> Void) {
    Task {
      if await deliver(run) { await refresh() }
    }
  }

  private func deliver(_ run: (Server, String) async throws -> Void) async -> Bool {
    guard let account, let session = snapshot?.session.id else { return false }
    do {
      try await run(Server(account: account), session)
      return true
    } catch {
      snapshot?.paused = nil
      snapshot?.position = nil
      WKInterfaceDevice.current().play(.failure)
      say(.failed, for: .seconds(3))
      return false
    }
  }

  private func say(_ new: Notice, for time: Duration) {
    notice = new
    noticing?.cancel()
    noticing = Task {
      try? await Task.sleep(for: time)
      if !Task.isCancelled { notice = nil }
    }
  }
}
