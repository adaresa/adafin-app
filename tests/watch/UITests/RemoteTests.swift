import XCTest

/// The remote on a simulated watch, against tests/watch/standin.mjs.
final class RemoteTests: XCTestCase {
  private let server = ProcessInfo.processInfo.environment["STANDIN"] ?? "http://127.0.0.1:8099"
  private let app = XCUIApplication()

  override func setUp() {
    continueAfterFailure = false
  }

  private func open(_ scene: String, signedIn: Bool = true, look: String = "") {
    ask("test/\(scene)", method: "POST")
    app.launchEnvironment["ADAFIN_WATCH_LOOK"] = look
    app.launchEnvironment["ADAFIN_WATCH_ACCOUNT"] =
      signedIn
      ? """
      {"server":"\(server)","token":"secret","userId":"me","deviceId":"phone",
       "headers":{"X-Proxy":"let-me-in"},"backSeconds":10,"forwardSeconds":30,"offersNext":true,"neverSkip":[]}
      """ : ""
    app.launch()
  }

  @discardableResult
  private func ask(_ path: String, method: String = "GET") -> String {
    var request = URLRequest(url: URL(string: "\(server)/\(path)")!)
    request.httpMethod = method
    var text = ""
    let done = expectation(description: path)
    URLSession.shared.dataTask(with: request) { data, _, _ in
      text = String(decoding: data ?? Data(), as: UTF8.self)
      done.fulfill()
    }.resume()
    wait(for: [done], timeout: 60)
    return text
  }

  private func said(_ command: String) -> Bool {
    for _ in 0..<20 {
      if ask("test/said").contains("\"\(command)\"") { return true }
      Thread.sleep(forTimeInterval: 0.25)
    }
    return false
  }

  private func picture(_ name: String, _ screenshot: XCUIScreenshot = XCUIScreen.main.screenshot()) {
    let picture = XCTAttachment(screenshot: screenshot)
    picture.name = name
    picture.lifetime = .keepAlways
    add(picture)
  }

  private func text(_ words: String) -> XCUIElement {
    app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch
  }

  private func see(_ words: String, line: UInt = #line) {
    XCTAssertTrue(text(words).waitForExistence(timeout: 60), "no “\(words)”", line: line)
  }

  func testPausesAndMoves() {
    open("episode")
    see("Harbour Lights")
    see("S1 E3 · The Long Way Round")
    see("SHIELD")
    picture("1-playing")
    app.buttons["Pause"].tap()
    XCTAssertTrue(app.buttons["Play"].waitForExistence(timeout: 5))
    XCTAssertTrue(said("Pause"))
    picture("2-paused")
    Thread.sleep(forTimeInterval: 7)
    XCTAssertTrue(app.buttons["Play"].exists, "still paused once the TV has answered")
    app.buttons["Play"].tap()
    XCTAssertTrue(said("Unpause"))
    app.buttons["Skip forward 30 seconds"].tap()
    XCTAssertTrue(said("Seek"))
    ask("test/episode", method: "POST")
    app.buttons["Skip back 10 seconds"].tap()
    XCTAssertTrue(said("Seek"))
  }

  func testSkipsTheIntro() {
    open("intro")
    let skip = app.buttons["Skip intro"]
    XCTAssertTrue(skip.waitForExistence(timeout: 60))
    picture("3-skip-intro")
    skip.tap()
    XCTAssertTrue(said("Seek"))
    see("2:3")
    XCTAssertFalse(skip.exists)
  }

  func testGoesToTheNextEpisode() {
    open("credits")
    let next = app.buttons["Next episode"]
    XCTAssertTrue(next.waitForExistence(timeout: 60))
    picture("4-next-episode")
    next.tap()
    XCTAssertTrue(said("NextTrack"))
    see("S1 E4 · Low Tide")
  }

  func testTurnsTheVolume() {
    open("film")
    see("Extraordinary")
    picture("5-film")
    // The sign beside the crown is gone again before the test hears that the turn is over.
    let turned = expectation(description: "pictures of the turn")
    var during: [XCUIScreenshot] = []
    DispatchQueue.global().async {
      for _ in 0..<8 {
        during.append(XCUIScreen.main.screenshot())
        Thread.sleep(forTimeInterval: 0.4)
      }
      turned.fulfill()
    }
    XCUIDevice.shared.rotateDigitalCrown(delta: 0.4)
    wait(for: [turned], timeout: 60)
    for (index, each) in during.enumerated() { picture("6-volume-\(index)", each) }
    XCTAssertTrue(said("VolumeUp") || said("VolumeDown"), "the crown reaches the TV")
  }

  func testLargestLettersAndAWristThatIsDown() {
    open("intro", look: "largest")
    XCTAssertTrue(app.buttons["Skip intro"].waitForExistence(timeout: 60))
    picture("11-largest-skip")
    ask("test/episode", method: "POST")
    XCTAssertTrue(app.buttons["Skip intro"].waitForNonExistence(timeout: 60))
    picture("12-largest-playing")
    open("nothing", look: "largest")
    see("Nothing playing")
    picture("13-largest-nothing")
    open("episode", look: "dimmed")
    see("Harbour Lights")
    picture("14-wrist-down")
  }

  func testSaysWhatIsWrong() {
    open("nothing")
    see("Nothing playing")
    picture("7-nothing")
    ask("test/episode", method: "POST")
    see("Harbour Lights")
    ask("test/down", method: "POST")
    see("reach your server")
    picture("8-unreachable")
    ask("test/episode", method: "POST")
    see("Harbour Lights")
    ask("test/signed-out", method: "POST")
    see("Open Adafin on your iPhone")
    picture("9-signed-out")
  }

  func testAPressThatDoesNotArrive() {
    open("episode")
    see("Harbour Lights")
    // The scene starts over, and takes nothing.
    ask("test/deaf", method: "POST")
    app.buttons["Pause"].tap()
    see("reach the TV")
    picture("10-did-not-reach")
    XCTAssertTrue(app.buttons["Pause"].waitForExistence(timeout: 5), "takes the press back")
  }
}
