import Foundation
import Security

/// The public CAs iOS trusts, for servers mpv meets in the middle of a stream: a playlist can name its
/// segments and keys on any host, and only mpv sees those addresses. iOS cannot list its store, so Mozilla's
/// list is shipped (`scripts/ios/update-mozilla-cas.sh`) and iOS is asked about each entry, which also
/// drops one it has stopped trusting since.
enum MpvPublicCAs {
	/// Asked once per app run; warm it off the player's queue.
	static let trusted: [Data] = {
		guard let file = bundledList, let pem = try? String(contentsOf: file, encoding: .utf8) else {
			Logger.shared.log("The list of public CAs is missing", type: "Error")
			return []
		}
		let startedAt = ProcessInfo.processInfo.systemUptime
		let trusted = MpvTls.certificates(inPem: pem).filter(isTrusted)
		let milliseconds = Int((ProcessInfo.processInfo.systemUptime - startedAt) * 1000)
		Logger.shared.log("\(trusted.count) public CAs ready for mpv in \(milliseconds) ms", type: "Info")
		return trusted
	}()

	/// Also keeps out what cannot be parsed: GnuTLS refuses the whole file for one bad entry.
	static func isTrusted(_ der: Data) -> Bool {
		guard let certificate = SecCertificateCreateWithData(nil, der as CFData) else { return false }
		var trust: SecTrust?
		guard SecTrustCreateWithCertificates(certificate, SecPolicyCreateBasicX509(), &trust) == errSecSuccess,
		      let trust else { return false }
		SecTrustSetNetworkFetchAllowed(trust, false)
		return SecTrustEvaluateWithError(trust, nil)
	}

	private static var bundledList: URL? {
		Bundle.main.url(forResource: "MpvPlayerCAs", withExtension: "bundle")
			.flatMap(Bundle.init(url:))?
			.url(forResource: "mozilla-cas", withExtension: "pem")
	}
}
