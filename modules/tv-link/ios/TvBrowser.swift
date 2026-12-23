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
  private(set) var tvs: [Tv] = []

  init(queue: DispatchQueue, onChange: @escaping ([Tv]) -> Void) {
    self.queue = queue
    self.onChange = onChange
  }

  func start() {
    guard browser == nil else { return }
    let browser = NWBrowser(
      for: .bonjourWithTXTRecord(type: "_androidtvremote2._tcp", domain: nil), using: .tcp)
    self.browser = browser
    browser.browseResultsChangedHandler = { [weak self] results, _ in
      self?.show(results)
    }
    browser.stateUpdateHandler = { [weak self, weak browser] state in
      // The system ends it in the background; the app starts it again when it's back.
      guard case .failed = state, let self, self.browser === browser else { return }
      self.stop()
    }
    browser.start(queue: queue)
  }

  /// The TVs stay known: one that was tapped can still be connected to.
  func stop() {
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
