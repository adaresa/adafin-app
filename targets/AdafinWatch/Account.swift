import Foundation

/// What the iPhone hands over (`features/watchApp/watchAccount.ts`): enough to be a remote with the
/// iPhone out of reach. Its token is the iPhone's own, so signing out there ends it here.
struct Account: Codable, Equatable {
  var server: String
  var token: String
  var userId: String
  /// The iPhone's, which is not a device to control from here.
  var deviceId: String?
  /// What the server's proxy asks for.
  var headers: [String: String]?
  var backSeconds: Int?
  var forwardSeconds: Int?
  var offersNext: Bool?
  var neverSkip: [String]?

  var back: Int { backSeconds ?? 10 }
  var forward: Int { forwardSeconds ?? 30 }

  /// Nil for the empty text of a signed-out iPhone.
  init?(json: String) {
    guard let account = try? JSONDecoder().decode(Account.self, from: Data(json.utf8)) else {
      return nil
    }
    self = account
  }
}

/// The account the server last refused. The iPhone may hand it over again before it notices, but the
/// same one can also be right later: a proxy refuses for a moment, and the iPhone's token stays good.
struct Refusal {
  private var account: Account?

  mutating func refuse(_ account: Account) { self.account = account }

  mutating func forget() { account = nil }

  /// What of the iPhone's word to use: nil is signed out.
  mutating func accept(_ handed: Account?) -> Account? {
    if handed == nil { forget() }
    return handed == account ? nil : handed
  }
}
