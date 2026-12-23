import Foundation

/// Which certificates mpv accepts. It reaches https through FFmpeg on GnuTLS, which has no CA store on iOS
/// and by default checks nothing: any server could pose as the user's. Android: `MpvTlsOptions.kt`.
enum MpvTls {
	/// The failure of a load whose server iOS does not trust, or could not reach to ask.
	static let notTrusted = "no trusted connection to the server"

	/// `host:port` for https, else nil: nothing else has a certificate.
	static func server(of url: URL) -> String? {
		guard url.scheme?.lowercased() == "https", let host = url.host?.lowercased(), !host.isEmpty else { return nil }
		return "\(host):\(url.port ?? 443)"
	}

	/// Everything above the server's own certificate, or that one alone when the user trusts it directly
	/// (self-signed, installed as a profile).
	static func anchors(ofChain chain: [Data]) -> [Data] {
		chain.count > 1 ? Array(chain.dropFirst()) : chain
	}

	/// DER certificates as PEM, the format of `tls-ca-file`.
	static func pem(of certificates: [Data]) -> String {
		certificates.map { der in
			let base64 = der.base64EncodedString(options: [.lineLength64Characters, .endLineWithLineFeed])
			return "-----BEGIN CERTIFICATE-----\n\(base64)\n-----END CERTIFICATE-----\n"
		}.joined()
	}

	/// The certificates of a PEM file as DER; text between them is skipped.
	static func certificates(inPem pem: String) -> [Data] {
		pem.components(separatedBy: "-----BEGIN CERTIFICATE-----").dropFirst().compactMap { part in
			guard let end = part.range(of: "-----END CERTIFICATE-----") else { return nil }
			return Data(base64Encoded: String(part[..<end.lowerBound]), options: .ignoreUnknownCharacters)
		}
	}

	/// Sets the check for a load; false when mpv refused it, and the load must not go on.
	/// Off for http, whose stream anyone on the way can already replace: a redirect to https is no worse.
	static func apply(to url: URL, caFile: String?, _ setOption: (String, String) -> Int32) -> Bool {
		let verify = url.scheme?.lowercased() == "http" ? "no" : "yes"
		let verifySet = setOption("tls-verify", verify) >= 0
		let fileSet = setOption("tls-ca-file", caFile ?? "") >= 0
		return verifySet && fileSet
	}
}
