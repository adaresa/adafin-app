import ExpoModulesCore
import Network

/// Connections to the remote service of Android TVs. What is said over them is features/tvLink's:
/// this side only finds the TVs and carries bytes, in base64.
public class TvLinkModule: Module {
  private let queue = DispatchQueue(label: "expo.modules.tvlink")
  private lazy var browser = TvBrowser(queue: queue) { [weak self] tvs in
    self?.sendEvent("onTvs", ["tvs": tvs.map { ["id": $0.id, "name": $0.name] }])
  }
  private var connections: [Int: TvConnection] = [:]

  public func definition() -> ModuleDefinition {
    Name("TvLink")

    Events("onTvs", "onData", "onClose")

    Function("startBrowsing") {
      self.queue.async { self.browser.start() }
    }

    Function("stopBrowsing") {
      self.queue.async { self.browser.stop() }
    }

    /// Off the main thread: the first call makes the key.
    AsyncFunction("getPhoneKey") { () -> String in
      try PhoneIdentity.publicKey(of: PhoneIdentity.load()).base64EncodedString()
    }.runOnQueue(queue)

    /// `id` is the caller's, so that it can listen before anything arrives.
    AsyncFunction("connect") { (id: Int, tvId: String, port: Int, promise: Promise) in
      guard
        let tv = self.browser.tvs.first(where: { $0.id == tvId }),
        let port = UInt16(exactly: port)
      else {
        return promise.reject("ERR_TV_LINK", "That TV isn't here anymore")
      }
      let identity: SecIdentity
      do {
        identity = try PhoneIdentity.load()
      } catch {
        return promise.reject("ERR_TV_LINK_IDENTITY", String(describing: error))
      }
      let connection = TvConnection(
        queue: self.queue,
        onData: { [weak self] data in
          self?.sendEvent("onData", ["id": id, "data": data.base64EncodedString()])
        },
        onClose: { [weak self] in
          self?.connections[id] = nil
          self?.sendEvent("onClose", ["id": id])
        })
      self.connections[id] = connection
      connection.open(tv.endpoint, port: port, identity: identity) { [weak self] result in
        switch result {
        case .success(let tvKey):
          promise.resolve(tvKey.base64EncodedString())
        case .failure(let error):
          self?.connections[id] = nil
          let refused = (error as? TvConnection.Failure) == .refused
          promise.reject(
            refused ? "ERR_TV_LINK_REFUSED" : "ERR_TV_LINK", String(describing: error))
        }
      }
    }.runOnQueue(queue)

    Function("send") { (id: Int, data: String) in
      guard let data = Data(base64Encoded: data) else { return }
      self.queue.async { self.connections[id]?.send(data) }
    }

    Function("close") { (id: Int) in
      self.queue.async { self.connections[id]?.close() }
    }

    OnDestroy {
      self.queue.async {
        self.browser.stop()
        self.connections.values.forEach { $0.close() }
      }
    }
  }
}
