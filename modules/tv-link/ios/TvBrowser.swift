import Foundation
import Network

/// The Android TVs on this network that take a remote. Everything here runs on `queue`.
final class TvBrowser {
  struct Tv: Equatable {
    /// The TV's own address where it gives one: its name can change.
    let id: String
    let name: String
    let endpoint: NWEndpoint
  }

  private let queue: DispatchQueue
  private let onChange: ([Tv]) -> Void
  private var browser: NWBrowser?
  private var wanted = false
  private(set) var tvs: [Tv] = []

  init(queue: DispatchQueue, onChange: @escaping ([Tv]) -> Void) {
    self.queue = queue
    self.onChange = onChange
  }

  /// How long the TVs of the last time stay shown when none of them is found again.
  private static let settling: TimeInterval = 3
  private static let retry: TimeInterval = 5

  func start() {
    wanted = true
    guard browser == nil else { return }
    // The phone may be on another network by now, where a browser that finds nothing says nothing.
    tvs = []
    let browser = NWBrowser(
      for: .bonjourWithTXTRecord(type: "_androidtvremote2._tcp", domain: nil), using: .tcp)
    self.browser = browser
    browser.browseResultsChangedHandler = { [weak self] results, _ in
      self?.show(results)
    }
    browser.stateUpdateHandler = { [weak self, weak browser] state in
      guard case .failed = state, let self, self.browser === browser else { return }
      self.browser = nil
      self.queue.asyncAfter(deadline: .now() + Self.retry) { [weak self] in
        if let self, self.wanted { self.start() }
      }
    }
    browser.start(queue: queue)
    queue.asyncAfter(deadline: .now() + Self.settling) { [weak self, weak browser] in
      guard let self, let browser, self.browser === browser, self.tvs.isEmpty else { return }
      self.onChange([])
    }
  }

  /// The TVs stay known: one that was tapped can still be connected to.
  func stop() {
    wanted = false
    browser?.cancel()
    browser = nil
  }

  private func show(_ results: Set<NWBrowser.Result>) {
    var found: [Tv] = []
    for result in results {
      guard case .service(let name, _, _, _) = result.endpoint else { continue }
      var id = name
      if case .bonjour(let record) = result.metadata, let address = record["bt"], !address.isEmpty {
        id = address
      }
      // One TV on two networks is one TV.
      if !found.contains(where: { $0.id == id }) {
        found.append(Tv(id: id, name: name, endpoint: result.endpoint))
      }
    }
    found.sort { ($0.name, $0.id) < ($1.name, $1.id) }
    guard found != tvs else { return }
    tvs = found
    onChange(found)
  }
}
