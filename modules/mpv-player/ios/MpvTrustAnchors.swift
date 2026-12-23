import CryptoKit
import Foundation
import Security
#if canImport(UIKit)
import UIKit
#endif

/// The CAs iOS trusts for the servers mpv streams from, as a PEM file for its `tls-ca-file`.
///
/// iOS cannot list its trust store, so each server is asked once: a TLS handshake that iOS judges as it does
/// the app's own requests (system CAs, and those the user trusts through a profile). Every anchor kept is one
/// iOS trusts anyway, so they share one file, whichever server they came from, together with the public CAs
/// (`MpvPublicCAs`). Forgotten when the app returns to the foreground, since the user may have removed a
/// profile in Settings.
final class MpvTrustAnchors {
	typealias Probe = (_ url: URL, _ headers: [String: String]?) -> [String: [Data]]

	static let shared: MpvTrustAnchors = {
		let anchors = MpvTrustAnchors()
		// While the first server is asked.
		DispatchQueue.global(qos: .userInitiated).async { _ = MpvPublicCAs.trusted }
		#if canImport(UIKit)
		_ = NotificationCenter.default.addObserver(
			forName: UIApplication.willEnterForegroundNotification, object: nil, queue: nil
		) { _ in anchors.forget() }
		#endif
		return anchors
	}()

	private let directory: URL
	private let publicCAs: () -> [Data]
	private let probe: Probe
	private let lock = NSLock()
	private var servers: Set<String> = []
	private var anchors: [Data] = []
	private var revision = 0

	init(
		directory: URL = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
			.appendingPathComponent("mpv-ca", isDirectory: true),
		publicCAs: @escaping () -> [Data] = { MpvPublicCAs.trusted },
		probe: @escaping Probe = ServerProbe.trustedChains
	) {
		self.directory = directory
		self.publicCAs = publicCAs
		self.probe = probe
	}

	/// The CA file for a load of `url`, or nil when iOS does not trust its server or could not reach it.
	/// Blocks for the handshake the first time.
	func caFile(for url: URL) -> String? {
		guard let server = MpvTls.server(of: url) else { return nil }
		if let known = lock.withLock({ servers.contains(server) ? anchors : nil }) { return write(known) }
		let (all, _) = add(probe(url, nil))
		return all.servers.contains(server) ? write(all.anchors) : nil
	}

	/// After a load that did not open: asks again, now with the request itself, so every server it is redirected
	/// to is judged too. The file to try once more with, or nil when that found no new CA. A changed certificate
	/// and a stream that lives on another server both end here.
	func caFile(followingRedirectsOf url: URL, headers: [String: String]?) -> String? {
		guard MpvTls.server(of: url) != nil else { return nil }
		let (all, grew) = add(probe(url, headers ?? [:]))
		return grew ? write(all.anchors) : nil
	}

	func forget() {
		lock.withLock {
			revision += 1
			servers = []
			anchors = []
		}
	}

	private func add(_ probed: @autoclosure () -> [String: [Data]]) -> (all: (servers: Set<String>, anchors: [Data]), grew: Bool) {
		let asked = lock.withLock { revision }
		let chains = probed()
		return lock.withLock {
			var all = (servers: servers, anchors: anchors)
			var grew = false
			for (server, chain) in chains.sorted(by: { $0.key < $1.key }) where !chain.isEmpty {
				all.servers.insert(server)
				for anchor in MpvTls.anchors(ofChain: chain) where !all.anchors.contains(anchor) {
					all.anchors.append(anchor)
					grew = true
				}
			}
			// Forgotten while asking: good for this load, not for the next.
			if asked == revision { (servers, anchors) = all }
			return (all, grew)
		}
	}

	/// Named after its content, so a file a stream is still reading never changes.
	private func write(_ anchors: [Data]) -> String? {
		let publicCAs = self.publicCAs()
		let pem = Data(MpvTls.pem(of: publicCAs + anchors.filter { !publicCAs.contains($0) }).utf8)
		let name = SHA256.hash(data: pem).map { String(format: "%02x", $0) }.joined()
		let file = directory.appendingPathComponent("\(name).pem")
		if FileManager.default.fileExists(atPath: file.path) { return file.path }
		do {
			try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
			try pem.write(to: file, options: .atomic)
			return file.path
		} catch {
			Logger.shared.log("No CA file for mpv: \(error.localizedDescription)", type: "Error")
			return nil
		}
	}
}

/// One request that notes the chain, server certificate first, of every https server iOS trusts on its way.
private final class ServerProbe: NSObject, URLSessionDataDelegate {
	private static let timeout: TimeInterval = 10
	private let handshakeOnly: Bool
	private let lock = NSLock()
	private var chains: [String: [Data]] = [:]
	private let done = DispatchSemaphore(value: 0)

	private init(handshakeOnly: Bool) {
		self.handshakeOnly = handshakeOnly
	}

	/// Without `headers` it stops after the first handshake, before any request reaches the server.
	static func trustedChains(of url: URL, headers: [String: String]?) -> [String: [Data]] {
		let probe = ServerProbe(handshakeOnly: headers == nil)
		var request = URLRequest(url: url, timeoutInterval: timeout)
		headers?.forEach { request.setValue($1, forHTTPHeaderField: $0) }
		request.setValue("bytes=0-0", forHTTPHeaderField: "Range")
		let session = URLSession(configuration: .ephemeral, delegate: probe, delegateQueue: nil)
		defer { session.invalidateAndCancel() }
		session.dataTask(with: request).resume()
		_ = probe.done.wait(timeout: .now() + timeout + 1)
		return probe.lock.withLock { probe.chains }
	}

	func urlSession(
		_ session: URLSession, didReceive challenge: URLAuthenticationChallenge,
		completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void
	) {
		let space = challenge.protectionSpace
		guard space.authenticationMethod == NSURLAuthenticationMethodServerTrust, let trust = space.serverTrust else {
			return completionHandler(.performDefaultHandling, nil)
		}
		if SecTrustEvaluateWithError(trust, nil), let chain = SecTrustCopyCertificateChain(trust) as? [SecCertificate] {
			let der = chain.map { SecCertificateCopyData($0) as Data }
			lock.withLock { chains["\(space.host.lowercased()):\(space.port)"] = der }
		}
		completionHandler(handshakeOnly ? .cancelAuthenticationChallenge : .performDefaultHandling, nil)
	}

	func urlSession(
		_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
		newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void
	) {
		// The server's token is not the next server's to read, and the handshake is all that is asked of it.
		completionHandler(request.url.map { URLRequest(url: $0, timeoutInterval: Self.timeout) })
	}

	func urlSession(
		_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
		completionHandler: @escaping (URLSession.ResponseDisposition) -> Void
	) {
		completionHandler(.cancel)
	}

	func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
		done.signal()
	}
}
