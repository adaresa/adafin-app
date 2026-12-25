import Foundation
import WatchConnectivity

/// The iPhone's end. The account travels as the application context, of which the system keeps the
/// newest one and delivers it when the watch is next there. targets/AdafinWatch/PhoneLink.swift reads it.
final class WatchLink: NSObject, WCSessionDelegate {
  static let shared = WatchLink()

  /// The context's one entry: the account as JSON, or empty once signed out.
  private static let accountKey = "account"

  private let queue = DispatchQueue(label: "adafin.watch-link")
  private var latest: [String: Any]?

  func start() {
    guard WCSession.isSupported() else { return }
    WCSession.default.delegate = self
    WCSession.default.activate()
  }

  func share(_ account: String?) {
    queue.async {
      self.latest = [Self.accountKey: account ?? ""]
      self.send()
    }
  }

  /// Fails without a watch or its app. `sessionWatchStateDidChange` tells when there is one.
  private func send() {
    let session = WCSession.default
    guard let latest, WCSession.isSupported(), session.activationState == .activated,
      session.isPaired, session.isWatchAppInstalled
    else { return }
    do {
      try session.updateApplicationContext(latest)
    } catch {
      NSLog("[WatchLink] The watch did not get the account: %@", error.localizedDescription)
    }
  }

  func session(
    _ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState,
    error: Error?
  ) {
    queue.async { self.send() }
  }

  func sessionWatchStateDidChange(_ session: WCSession) {
    queue.async { self.send() }
  }

  /// A watch app that was just installed asks, instead of waiting for the next change.
  func session(
    _ session: WCSession, didReceiveMessage message: [String: Any],
    replyHandler: @escaping ([String: Any]) -> Void
  ) {
    queue.async { replyHandler(self.latest ?? session.applicationContext) }
  }

  func sessionDidBecomeInactive(_ session: WCSession) {}

  /// Another watch was put on.
  func sessionDidDeactivate(_ session: WCSession) {
    session.activate()
  }
}
