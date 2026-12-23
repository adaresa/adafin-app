import Foundation

struct Logger {
	static let shared = Logger()
	func log(_ message: String, type: String) {}
}

@main
enum MpvTlsTests {
	static func expect<T: Equatable>(_ actual: T, _ expected: T, _ label: String) {
		precondition(actual == expected, "\(label): got \(actual), expected \(expected)")
	}

	static let https = URL(string: "https://media.example/stream?token=a")!

	static func main() throws {
		options()
		pem()
		try anchors()
		try publicCAs()
		print("MpvTlsTests passed")
	}

	static func options() {
		var set: [String] = []
		let record: (String, String) -> Int32 = { set.append("\($0)=\($1)"); return 0 }

		expect(MpvTls.apply(to: https, caFile: "/ca.pem", record), true, "mpv takes the options")
		expect(set, ["tls-verify=yes", "tls-ca-file=/ca.pem"], "https is checked")
		set = []
		_ = MpvTls.apply(to: URL(string: "HTTP://media.example/stream")!, caFile: nil, record)
		expect(set, ["tls-verify=no", "tls-ca-file="], "an http server that redirects to https still plays")
		set = []
		_ = MpvTls.apply(to: URL(fileURLWithPath: "/a.mkv"), caFile: nil, record)
		expect(set, ["tls-verify=yes", "tls-ca-file="], "a download leaves the check on for what it may add")
		for refused in ["tls-verify", "tls-ca-file"] {
			expect(MpvTls.apply(to: https, caFile: "/ca.pem") { name, _ in name == refused ? -5 : 0 }, false,
			       "a refused \(refused) stops the load")
		}

		expect(MpvTls.server(of: URL(string: "HTTPS://Media.example/a")!), "media.example:443", "the default port")
		expect(MpvTls.server(of: URL(string: "https://media.example:8920/a")!), "media.example:8920", "its own port")
		expect(MpvTls.server(of: URL(string: "http://media.example/a")!), nil, "http has no certificate")
		expect(MpvTls.server(of: URL(fileURLWithPath: "/a.mkv")), nil, "nor has a file")
	}

	static func pem() {
		let lines = MpvTls.pem(of: [Data(repeating: 7, count: 100)]).split(separator: "\n").map(\.count)
		expect(lines, [27, 64, 64, 8, 25], "base64 in lines of 64 between the markers")
		let leaf = Data([1]), intermediate = Data([2]), root = Data([3])
		let file = "# A name\n\(MpvTls.pem(of: [leaf]))\n# Another\n\(MpvTls.pem(of: [root]))"
		expect(MpvTls.certificates(inPem: file), [leaf, root], "read back, names skipped")
		expect(MpvTls.anchors(ofChain: [leaf, intermediate, root]), [intermediate, root], "a CA's chain")
		expect(MpvTls.anchors(ofChain: [leaf]), [leaf], "a self-signed server the user trusts")
	}

	static func anchors() throws {
		let directory = FileManager.default.temporaryDirectory.appendingPathComponent("mpv-ca-\(UUID().uuidString)")
		defer { try? FileManager.default.removeItem(at: directory) }
		let leaf = Data([1]), home = Data([2]), cdn = Data([3]), renewed = Data([4])
		var chains: [String: [Data]] = [:]
		var probes: [Bool] = []
		var whileProbing: () -> Void = {}
		let trust = MpvTrustAnchors(directory: directory, publicCAs: { [] }) { _, headers in
			probes.append(headers != nil)
			whileProbing()
			return chains
		}
		func holds(_ file: String?, _ expected: [Data], _ label: String) throws {
			guard let file else { preconditionFailure("\(label): no file") }
			expect(try String(contentsOfFile: file, encoding: .utf8), MpvTls.pem(of: expected), label)
		}

		expect(trust.caFile(for: https), nil, "a server iOS does not trust gets no file")
		expect(trust.caFile(for: URL(string: "http://media.example/a")!), nil, "http asks nobody")
		expect(probes, [false], "one handshake, without the request's headers")

		chains = ["media.example:443": [leaf, home]]
		let first = trust.caFile(for: https)
		try holds(first, [home], "refused before, trusted now")
		expect(trust.caFile(for: https), first, "the same file")
		expect(probes, [false, false], "a known server is not asked again")

		expect(trust.caFile(followingRedirectsOf: https, headers: nil), nil, "nothing new: no second try")
		expect(probes.last, true, "the real request, so redirects show")
		chains = ["media.example:443": [leaf, home], "cdn.example:443": [leaf, cdn]]
		let second = trust.caFile(followingRedirectsOf: https, headers: ["Authorization": "a"])
		try holds(second, [home, cdn], "the stream's own server joins")
		try holds(first, [home], "a file in use never changes")
		chains = ["media.example:443": [leaf, renewed]]
		try holds(trust.caFile(followingRedirectsOf: https, headers: nil), [home, cdn, renewed], "a changed certificate")

		trust.forget()
		chains = [:]
		expect(trust.caFile(for: https), nil, "a CA removed in Settings is not trusted after the return")

		chains = ["media.example:443": [leaf, home]]
		whileProbing = { trust.forget() }
		try holds(trust.caFile(for: https), [home], "forgotten meanwhile: this load still has its answer")
		whileProbing = {}
		let before = probes.count
		_ = trust.caFile(for: https)
		expect(probes.count, before + 1, "but the next one asks again")
	}

	/// Against the Mac's own trust store. Arguments: the shipped list, and a CA nobody trusts.
	static func publicCAs() throws {
		let directory = FileManager.default.temporaryDirectory.appendingPathComponent("mpv-ca-\(UUID().uuidString)")
		defer { try? FileManager.default.removeItem(at: directory) }
		let shipped = MpvTls.certificates(inPem: try String(contentsOfFile: CommandLine.arguments[1], encoding: .utf8))
		let stranger = MpvTls.certificates(inPem: try String(contentsOfFile: CommandLine.arguments[2], encoding: .utf8))
		let trusted = shipped.filter(MpvPublicCAs.isTrusted)
		print("\(trusted.count) of \(shipped.count) shipped CAs are trusted here")
		precondition(trusted.count > shipped.count / 2, "most of Mozilla's list is trusted by Apple too")
		expect(stranger.count, 1, "the stranger")
		expect(MpvPublicCAs.isTrusted(stranger[0]), false, "a CA nobody trusts stays out")
		expect(MpvPublicCAs.isTrusted(Data([1])), false, "so does what is not a certificate")

		let home = Data([2])
		let trust = MpvTrustAnchors(directory: directory, publicCAs: { [trusted[0], trusted[1]] }) { _, _ in
			["media.example:443": [Data([1]), home, trusted[1]]]
		}
		let file = trust.caFile(for: https)!
		expect(MpvTls.certificates(inPem: try String(contentsOfFile: file, encoding: .utf8)),
		       [trusted[0], trusted[1], home], "public CAs and the server's own, each once")
	}
}
