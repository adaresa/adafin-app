import Foundation

/// The few requests a remote makes. Plain HTTP and no socket: watchOS keeps sockets for apps that play
/// audio (Apple's TN3135), and hands requests to the iPhone's connection when that is near.
struct Server {
  enum Failure: Error {
    /// The token is no longer good: the iPhone signed out.
    case signedOut
    case unreachable
  }

  let account: Account

  private static let session: URLSession = {
    let configuration = URLSessionConfiguration.ephemeral
    configuration.timeoutIntervalForRequest = 8
    configuration.timeoutIntervalForResource = 12
    configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
    return URLSession(configuration: configuration)
  }()

  func sessions() async throws -> [Session] {
    try await read("Sessions", ["controllableByUserId": account.userId])
  }

  func segments(of item: String) async throws -> [Segment] {
    struct Answer: Decodable {
      struct Entry: Decodable {
        var type: String?
        var start: Double?
        var end: Double?

        enum CodingKeys: String, CodingKey {
          case type = "Type"
          case start = "StartTicks"
          case end = "EndTicks"
        }
      }
      var items: [Entry]?
      enum CodingKeys: String, CodingKey { case items = "Items" }
    }
    let answer: Answer = try await read("MediaSegments/\(item)")
    return (answer.items ?? []).compactMap { entry in
      guard let kind = entry.type.flatMap(Segment.Kind.init), let start = entry.start,
        let end = entry.end
      else { return nil }
      return Segment(kind: kind, start: start / ticksPerSecond, end: end / ticksPerSecond)
    }
  }

  func hasNextEpisode(after item: String, of series: String) async throws -> Bool {
    struct Answer: Decodable {
      struct Entry: Decodable {
        var id: String
        enum CodingKeys: String, CodingKey { case id = "Id" }
      }
      var items: [Entry]
      enum CodingKeys: String, CodingKey { case items = "Items" }
    }
    let answer: Answer = try await read(
      "Shows/\(series)/Episodes", ["userId": account.userId, "adjacentTo": item])
    guard let at = answer.items.firstIndex(where: { $0.id == item }) else { return true }
    return at < answer.items.count - 1
  }

  /// Pause, Unpause, Seek or NextTrack.
  func playstate(_ command: String, on session: String, seekTo seconds: Double? = nil) async throws {
    let query = seconds.map { ["seekPositionTicks": String(Int64($0 * ticksPerSecond))] } ?? [:]
    try await send("Sessions/\(session)/Playing/\(command)", query)
  }

  /// VolumeUp or VolumeDown: one step, as from the TV's own remote.
  func command(_ command: String, on session: String) async throws {
    try await send("Sessions/\(session)/Command/\(command)")
  }

  private func read<Answer: Decodable>(_ path: String, _ query: [String: String] = [:]) async throws
    -> Answer
  {
    let data = try await request("GET", path, query)
    // A reverse proxy can answer with a page of its own.
    guard let answer = try? JSONDecoder().decode(Answer.self, from: data) else {
      throw Failure.unreachable
    }
    return answer
  }

  private func send(_ path: String, _ query: [String: String] = [:]) async throws {
    _ = try await request("POST", path, query)
  }

  private func request(_ method: String, _ path: String, _ query: [String: String]) async throws
    -> Data
  {
    guard var url = URL(string: account.server) else { throw Failure.unreachable }
    url.append(path: path)
    if !query.isEmpty { url.append(queryItems: query.map { URLQueryItem(name: $0, value: $1) }) }
    var request = URLRequest(url: url)
    request.httpMethod = method
    // Only the token: the server knows the device it belongs to, and keeps the iPhone's name for it.
    request.setValue("MediaBrowser Token=\"\(account.token)\"", forHTTPHeaderField: "Authorization")
    for (name, value) in account.headers ?? [:] {
      request.setValue(value, forHTTPHeaderField: name)
    }
    let data: Data
    let response: URLResponse
    do {
      (data, response) = try await Self.session.data(for: request)
    } catch is CancellationError {
      throw CancellationError()
    } catch let error as URLError where error.code == .cancelled {
      throw CancellationError()
    } catch {
      throw Failure.unreachable
    }
    switch (response as? HTTPURLResponse)?.statusCode ?? 0 {
    case 200..<300: return data
    case 401: throw Failure.signedOut
    default: throw Failure.unreachable
    }
  }
}
