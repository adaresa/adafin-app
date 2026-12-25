import Foundation

@main
enum WatchRemoteTests {
  static func main() {
    accounts()
    refusals()
    picks()
    presses()
    offers()
    print("WatchRemote: ok")
  }

  static func expect(_ condition: Bool, _ message: String, line: UInt = #line) {
    if !condition { fatalError(message, line: line) }
  }

  static let account = Account(
    json: #"{"server":"https://a.b","token":"t","userId":"me","deviceId":"phone","later":1}"#)!

  static func session(
    _ id: String, user: String = "me", device: String = "tv", type: String? = "Episode",
    paused: Bool = false, position: Double = 100, client: String = "Adafin", old: Bool = false
  ) -> Session {
    var session = Session()
    session.id = id
    session.userId = user
    session.deviceId = device
    session.client = client
    session.supportsRemoteControl = true
    session.supportedCommands = old ? [] : ["SetSubtitleStreamIndex"]
    if let type {
      session.item = .init(id: "item", type: type, runTimeTicks: 1000 * ticksPerSecond)
    }
    session.playState = .init(
      positionTicks: position * ticksPerSecond, isPaused: paused, canSeek: true)
    return session
  }

  static func refusals() {
    var refusal = Refusal()
    expect(refusal.accept(account) == account, "an account is used")
    refusal.refuse(account)
    expect(refusal.accept(account) == nil, "not the one just refused")
    var other = account
    other.headers = ["X-Proxy": "corrected"]
    expect(refusal.accept(other) == other, "the same token with another header is another try")
    expect(refusal.accept(nil) == nil && refusal.accept(account) == account, "signed out and in again")
    refusal.refuse(account)
    refusal.forget()
    expect(refusal.accept(account) == account, "and once the app was away")
  }

  static func accounts() {
    expect(Account(json: "") == nil, "a signed-out iPhone sends nothing to use")
    expect(account.back == 10 && account.forward == 30, "an iPhone that says less still works")
  }

  static func picks() {
    func pick(_ sessions: [Session], current: String? = nil) -> String? {
      pickSession(sessions, account: account, current: current)?.id
    }
    expect(pick([session("a", paused: true), session("b")]) == "b", "a playing one first")
    expect(pick([session("a"), session("b")]) == "a", "the first of two that play")
    expect(pick([session("a", paused: true), session("b")], current: "a") == "a", "stays with the one shown")
    expect(pick([session("a", user: "other")]) == nil, "never somebody else's")
    expect(pick([session("a", device: "phone")]) == nil, "never the iPhone it came from")
    expect(pick([session("a", type: "Audio")]) == nil, "no music")
    expect(pick([session("a", type: nil)]) == nil, "nothing plays there")
    expect(!session("a", old: true).canSeek, "an old Adafin takes only play and pause")
    expect(session("a", client: "Other", old: true).canSeek, "another player says for itself")
  }

  static func presses() {
    let start = Date(timeIntervalSince1970: 1000)
    func after(_ seconds: Double) -> Date { start.addingTimeInterval(seconds) }
    var shown = Snapshot(session: session("a"), at: start)
    expect(shown.position(at: after(3)) == 103, "counts on by itself")
    expect(shown.position(at: after(5000)) == 1000, "up to the end")

    shown.paused = .init(value: true, at: start)
    shown.position = .init(value: 100, at: start)
    expect(shown.isPaused(at: after(1)), "a press shows at once")
    expect(!shown.isPaused(at: after(7)), "and is taken back when nothing confirms it")
    let late = shown.updated(with: session("a", position: 101), at: after(1))
    expect(late.isPaused(at: after(1)), "an answer from before the press changes nothing")
    let confirmed = late.updated(with: session("a", paused: true, position: 101), at: after(2))
    expect(confirmed.paused == nil && confirmed.position == nil, "the TV confirms both")
    expect(confirmed.position(at: after(9)) == 101, "a paused video stands still")

    shown = Snapshot(session: session("a"), at: start)
    shown.position = .init(value: 400, at: start)
    let before = shown.updated(with: session("a", position: 102), at: after(2))
    expect(before.position(at: after(2)) == 402, "keeps to where it was sent")
    let there = before.updated(with: session("a", position: 403), at: after(4))
    expect(there.position == nil, "until the TV is there")

    var next = session("a")
    next.item?.id = "next"
    expect(shown.updated(with: next, at: after(1)).position == nil, "a press was meant for its video")
  }

  static func offers() {
    let intro = Segment(kind: .intro, start: 20, end: 80)
    let credits = Segment(kind: .outro, start: 900, end: 1000)
    func at(
      _ position: Double, _ segments: [Segment] = [intro, credits], never: [String] = [],
      next: Bool = false
    ) -> Offer? {
      offer(at: position, duration: 1000, segments: segments, neverSkip: never, hasNext: next)
    }
    expect(at(19) == nil && at(80) == nil, "nothing outside a segment")
    expect(at(20) == .skip(.intro, to: 80), "skips to its end")
    expect(at(20, never: ["Intro"]) == nil, "unless this kind is never skipped")
    expect(at(920) == .skip(.outro, to: 998), "credits to the end leave the TV its own ending")
    expect(at(999) == nil, "and never go backwards")
    expect(at(920, next: true) == .nextEpisode, "the next episode during the last credits")
    expect(at(995, [], next: true) == .nextEpisode, "or in the last seconds")
    let early = Segment(kind: .outro, start: 800, end: 900)
    expect(at(850, [early], next: true) == .skip(.outro, to: 900), "a scene after the credits is not missed")
    let recap = Segment(kind: .recap, start: 0, end: 50)
    expect(at(30, [intro, recap]) == .skip(.recap, to: 50), "the recap before the intro it overlaps")
  }
}
