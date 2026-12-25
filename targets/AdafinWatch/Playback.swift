import Foundation

// What the TV plays and what to show of it: the phone remote's rules (`features/remote/remoteState.ts`,
// `useRemoteSkip.ts`), kept free of the screen and the network so that tests/watch can run them alone.

let ticksPerSecond = 10_000_000.0

/// A device's entry in Jellyfin's `/Sessions`, the parts a remote needs.
struct Session: Decodable, Equatable {
  struct Item: Decodable, Equatable {
    var id: String
    var name: String?
    var type: String?
    var mediaType: String?
    var seriesId: String?
    var seriesName: String?
    var season: Int?
    var episode: Int?
    var year: Int?
    var runTimeTicks: Double?

    enum CodingKeys: String, CodingKey {
      case id = "Id"
      case name = "Name"
      case type = "Type"
      case mediaType = "MediaType"
      case seriesId = "SeriesId"
      case seriesName = "SeriesName"
      case season = "ParentIndexNumber"
      case episode = "IndexNumber"
      case year = "ProductionYear"
      case runTimeTicks = "RunTimeTicks"
    }
  }

  struct PlayState: Decodable, Equatable {
    var positionTicks: Double?
    var isPaused: Bool?
    var canSeek: Bool?

    enum CodingKeys: String, CodingKey {
      case positionTicks = "PositionTicks"
      case isPaused = "IsPaused"
      case canSeek = "CanSeek"
    }
  }

  var id: String?
  var userId: String?
  var deviceId: String?
  var deviceName: String?
  var client: String?
  var supportsRemoteControl: Bool?
  var supportedCommands: [String]?
  var item: Item?
  var playState: PlayState?

  enum CodingKeys: String, CodingKey {
    case id = "Id"
    case userId = "UserId"
    case deviceId = "DeviceId"
    case deviceName = "DeviceName"
    case client = "Client"
    case supportsRemoteControl = "SupportsRemoteControl"
    case supportedCommands = "SupportedCommands"
    case item = "NowPlayingItem"
    case playState = "PlayState"
  }

  var isPaused: Bool { playState?.isPaused ?? false }
  /// An Adafin that doesn't list this command is from before it took more than play and pause.
  var isOldAdafin: Bool { client == "Adafin" && !takes("SetSubtitleStreamIndex") }
  var canSeek: Bool { playState?.canSeek == true && !isOldAdafin }
  var hasEpisodes: Bool { item?.type == "Episode" && !isOldAdafin }
  var canChangeVolume: Bool { takes("VolumeUp") }

  private func takes(_ command: String) -> Bool { supportedCommands?.contains(command) ?? false }
}

/// The device to be a remote for: the one shown now, else another of this person's that plays a video,
/// a playing one first. An administrator's list holds everyone's.
func pickSession(_ sessions: [Session], account: Account, current: String?) -> Session? {
  func rank(_ session: Session) -> Int {
    (session.id == current ? 2 : 0) + (session.isPaused ? 0 : 1)
  }
  let mine = sessions.filter {
    $0.id != nil && $0.item != nil && $0.item?.mediaType != "Audio" && $0.item?.type != "Audio"
      && $0.supportsRemoteControl == true && $0.deviceId != account.deviceId
      && $0.userId == account.userId
  }
  // The first of equals: the server's order is all there is to go by then.
  return mine.reduce(nil) { best, next in
    guard let best else { return next }
    return rank(next) > rank(best) ? next : best
  }
}

/// What the device last said and when, with what was pressed here and it has not confirmed yet.
struct Snapshot: Equatable {
  struct Press<Value: Equatable>: Equatable {
    var value: Value
    var at: Date
  }

  /// How long a press is shown before the device confirms it.
  static let pendingSeconds = 6.0
  /// Nearer than this, the device is where it was sent.
  static let arrivedSeconds = 4.0

  var session: Session
  var at: Date
  /// Since when it plays nothing: its next episode may be on its way.
  var betweenSince: Date?
  var paused: Press<Bool>?
  /// In seconds.
  var position: Press<Double>?

  var duration: Double { (session.item?.runTimeTicks ?? 0) / ticksPerSecond }
  private var reported: Double { (session.playState?.positionTicks ?? 0) / ticksPerSecond }

  func isPaused(at now: Date) -> Bool {
    fresh(paused, now)?.value ?? (betweenSince != nil || session.isPaused)
  }

  /// Seconds into the video, counted on from the last word.
  func position(at now: Date) -> Double {
    let from = fresh(position, now) ?? Press(value: reported, at: at)
    let played = isPaused(at: now) ? 0 : max(0, now.timeIntervalSince(from.at))
    let position = max(0, from.value + played)
    return duration > 0 ? min(position, duration) : position
  }

  /// The device's new word, keeping the presses it doesn't answer yet.
  func updated(with new: Session, at now: Date) -> Snapshot {
    var next = Snapshot(session: new, at: now)
    guard new.id == session.id, new.item?.id == session.item?.id else { return next }
    if let press = fresh(paused, now), press.value != new.isPaused { next.paused = press }
    if let press = fresh(position, now) {
      let still = next.paused?.value ?? new.isPaused
      let expected = press.value + (still ? 0 : now.timeIntervalSince(press.at))
      if abs(next.reported - expected) > Self.arrivedSeconds { next.position = press }
    }
    return next
  }

  private func fresh<Value>(_ press: Press<Value>?, _ now: Date) -> Press<Value>? {
    guard let press, now.timeIntervalSince(press.at) < Self.pendingSeconds else { return nil }
    return press
  }
}

/// A part of the video Jellyfin knows about, in seconds.
struct Segment: Equatable {
  enum Kind: String, CaseIterable {
    // The order decides when two overlap.
    case commercial = "Commercial"
    case recap = "Recap"
    case intro = "Intro"
    case preview = "Preview"
    case outro = "Outro"
  }

  var kind: Kind
  var start: Double
  var end: Double
}

/// What the TV's own card offers at this moment.
enum Offer: Equatable {
  case skip(Segment.Kind, to: Double)
  case nextEpisode
}

/// Credits that end this close to the end run to it.
private let afterCreditsSeconds = 5.0
/// The last seconds, where the next episode is offered without credits too.
private let nextEpisodeSeconds = 10.0

func offer(
  at position: Double, duration: Double, segments: [Segment], neverSkip: [String], hasNext: Bool
) -> Offer? {
  let active = Segment.Kind.allCases.lazy
    .filter { !neverSkip.contains($0.rawValue) }
    .compactMap { kind in
      segments.first { $0.kind == kind && position >= $0.start && position < $0.end }
    }
    .first

  let atEnd = duration > 0 && duration - position < nextEpisodeSeconds
  let inLastCredits =
    active?.kind == .outro && !(duration > 0 && duration - active!.end > afterCreditsSeconds)
  if hasNext && (atEnd || inLastCredits) { return .nextEpisode }

  guard let active else { return nil }
  var target = active.end
  if active.kind == .outro && duration > 0 && target >= duration {
    // Short of the end, so that the TV ends the video itself. Never backwards.
    target = max(0, duration - 2)
    if target <= position { return nil }
  }
  return .skip(active.kind, to: target)
}
