import Foundation
import WatchConnectivity

/// The watch's end of modules/watch-link. The system keeps the last account handed over, also while
/// neither app runs, so nothing is stored here.
final class PhoneLink: NSObject, WCSessionDelegate {
  private static let accountKey = "account"

  private let onAccount: @MainActor (Account?) -> Void

  init(onAccount: @escaping @MainActor (Account?) -> Void) {
    self.onAccount = onAccount
    super.init()
    WCSession.default.delegate = self
    WCSession.default.activate()
  }

  /// Asks the iPhone, which this wakes. For a watch app that was just installed, or a token refused.
  func ask() {
    let session = WCSession.default
    guard session.activationState == .activated, session.isReachable else { return }
    session.sendMessage(
      ["want": Self.accountKey], replyHandler: { self.read($0) }, errorHandler: { _ in })
  }

  /// Without the entry the iPhone has said nothing yet, which is no reason to sign out.
  private func read(_ context: [String: Any]) {
    guard let json = context[Self.accountKey] as? String else { return }
    Task { @MainActor in self.onAccount(Account(json: json)) }
  }

  func session(
    _ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState,
    error: Error?
  ) {
    if session.receivedApplicationContext[Self.accountKey] == nil {
      Task { @MainActor in self.onAccount(nil) }
      ask()
    } else {
      read(session.receivedApplicationContext)
    }
  }

  func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) {
    read(context)
  }

  func sessionReachabilityDidChange(_ session: WCSession) {
    if session.receivedApplicationContext[Self.accountKey] == nil { ask() }
  }
}
