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
