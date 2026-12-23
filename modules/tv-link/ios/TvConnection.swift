import Foundation
import Network
import Security

/// One TLS connection to a TV, with this phone's certificate. Everything here runs on `queue`.
final class TvConnection {
  private static let patience: TimeInterval = 8

  private let queue: DispatchQueue
  private let onData: (Data) -> Void
  private let onClose: () -> Void
  private var connection: NWConnection?
  private var closed = false
  private var opened: ((Result<Data, Error>) -> Void)?
  /// From the certificate the TV showed.
  private var tvKey: Data?

  enum Failure: Error {
    case unreachable
    /// It was there, and ended the handshake: how some TVs turn away a phone they don't know.
    case refused
  }

  init(queue: DispatchQueue, onData: @escaping (Data) -> Void, onClose: @escaping () -> Void) {
    self.queue = queue
    self.onData = onData
    self.onClose = onClose
  }

  /// Answers with the TV's public key (PKCS#1).
  func open(
    _ tv: NWEndpoint, port: UInt16, identity: SecIdentity,
    done: @escaping (Result<Data, Error>) -> Void
  ) {
    opened = done
    queue.asyncAfter(deadline: .now() + Self.patience) { [weak self] in
      if self?.opened != nil { self?.close() }
    }
    findHost(of: tv) { [weak self] host in
      guard let self, !self.closed else { return }
      guard let host, let port = NWEndpoint.Port(rawValue: port) else { return self.close() }
      self.connect(to: .hostPort(host: host, port: port), identity: identity)
    }
  }

  func send(_ data: Data) {
    connection?.send(content: data, completion: .contentProcessed { _ in })
  }

  func close(_ failure: Failure = .unreachable) {
    guard !closed else { return }
    closed = true
    connection?.cancel()
    connection = nil
    if let opened {
      self.opened = nil
      opened(.failure(failure))
    } else {
      onClose()
    }
  }

  /// The service has one port and pairing another, so the address behind its name is needed. Only a
  /// connection tells it.
  private func findHost(of tv: NWEndpoint, done: @escaping (NWEndpoint.Host?) -> Void) {
    if case .hostPort(let host, _) = tv { return done(host) }
    let probe = NWConnection(to: tv, using: .tcp)
    connection = probe
    probe.stateUpdateHandler = { [weak self] state in
      switch state {
      case .ready:
        var host: NWEndpoint.Host?
        if case .hostPort(let found, _) = probe.currentPath?.remoteEndpoint { host = found }
        probe.stateUpdateHandler = nil
        probe.cancel()
        done(host)
      case .failed:
        self?.close()
      default:
        break
      }
    }
    probe.start(queue: queue)
  }

  private func connect(to endpoint: NWEndpoint, identity: SecIdentity) {
    guard let local = sec_identity_create(identity) else { return close() }
    let tls = NWProtocolTLS.Options()
    sec_protocol_options_set_local_identity(tls.securityProtocolOptions, local)
    sec_protocol_options_set_min_tls_protocol_version(tls.securityProtocolOptions, .TLSv12)
    // A TV signs its certificate itself. The code it shows proves that both ends see the same one,
    // and all a connection carries after that is "open Adafin".
    sec_protocol_options_set_verify_block(
      tls.securityProtocolOptions,
      { [weak self] _, trust, answer in
        let trust = sec_trust_copy_ref(trust).takeRetainedValue()
        let shown = (SecTrustCopyCertificateChain(trust) as? [SecCertificate])?.first
        self?.tvKey = shown.flatMap(PhoneIdentity.publicKey(of:))
        answer(self?.tvKey != nil)
      }, queue)

    let connection = NWConnection(to: endpoint, using: NWParameters(tls: tls))
    self.connection = connection
    connection.stateUpdateHandler = { [weak self] state in
      guard let self else { return }
      switch state {
      case .ready:
        guard let tvKey = self.tvKey, let opened = self.opened else { return self.close() }
        self.opened = nil
        opened(.success(tvKey))
        self.receive()
      // Nobody listens there, or the TV hung up.
      case .waiting(let error), .failed(let error):
        if case .tls = error { self.close(.refused) } else { self.close() }
      default:
        break
      }
    }
    connection.start(queue: queue)
  }

  private func receive() {
    connection?.receive(minimumIncompleteLength: 1, maximumLength: 65536) {
      [weak self] data, _, ended, error in
      guard let self, !self.closed else { return }
      if let data, !data.isEmpty { self.onData(data) }
      if ended || error != nil { self.close() } else { self.receive() }
    }
  }
}
