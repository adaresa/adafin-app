import Foundation
import Security

/// A certificate this phone signs for itself. A TV pairs with the key inside and reads nothing else
/// of it. iOS has no call that makes one, so its few fields are written here.
enum SelfSignedCertificate {
  /// `publicKey` as the Security framework exports an RSA key (PKCS#1).
  static func make(
    commonName: String,
    serial: Data,
    publicKey: Data,
    sign: (Data) throws -> Data
  ) throws -> Data {
    let name = sequence(
      element(0x31, sequence(oid(commonNameOid) + element(0x0C, Data(commonName.utf8)))))
    // Never looked at, but a certificate has them.
    let validity = sequence(
      element(0x17, Data("240101000000Z".utf8)) + element(0x17, Data("491231235959Z".utf8)))
    let key = sequence(algorithm(rsaEncryptionOid) + bitString(publicKey))
    let body = sequence(
      element(0xA0, element(0x02, Data([2])))
        + element(0x02, positive(serial))
        + algorithm(sha256WithRsaOid)
        + name + validity + name + key)
    return sequence(body + algorithm(sha256WithRsaOid) + bitString(try sign(body)))
  }

  private static let commonNameOid: [UInt8] = [0x55, 0x04, 0x03]
  private static let rsaEncryptionOid: [UInt8] = [0x2A, 0x86, 0x48, 0x86, 0xF7, 0x0D, 0x01, 0x01, 0x01]
  private static let sha256WithRsaOid: [UInt8] = [0x2A, 0x86, 0x48, 0x86, 0xF7, 0x0D, 0x01, 0x01, 0x0B]

  private static func element(_ tag: UInt8, _ content: Data) -> Data {
    var length = Data()
    if content.count < 0x80 {
      length.append(UInt8(content.count))
    } else {
      var bytes: [UInt8] = []
      var rest = content.count
      while rest > 0 {
        bytes.insert(UInt8(rest & 0xFF), at: 0)
        rest >>= 8
      }
      length.append(0x80 | UInt8(bytes.count))
      length.append(contentsOf: bytes)
    }
    return Data([tag]) + length + content
  }

  private static func sequence(_ content: Data) -> Data { element(0x30, content) }
  private static func oid(_ bytes: [UInt8]) -> Data { element(0x06, Data(bytes)) }
  private static func bitString(_ content: Data) -> Data { element(0x03, Data([0]) + content) }
  private static func algorithm(_ bytes: [UInt8]) -> Data { sequence(oid(bytes) + Data([0x05, 0x00])) }

  /// A leading bit would make the number negative.
  private static func positive(_ bytes: Data) -> Data {
    let digits = Data(bytes.drop { $0 == 0 })
    guard let first = digits.first else { return Data([0]) }
    return first & 0x80 == 0 ? digits : Data([0]) + digits
  }
}
