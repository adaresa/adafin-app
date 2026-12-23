import Foundation
import Security

@main
enum SelfSignedCertificateTests {
  static func main() throws {
    var error: Unmanaged<CFError>?
    let key = SecKeyCreateRandomKey(
      [kSecAttrKeyType: kSecAttrKeyTypeRSA, kSecAttrKeySizeInBits: 2048] as CFDictionary, &error)!
    let publicKey = SecKeyCopyExternalRepresentation(SecKeyCopyPublicKey(key)!, &error)! as Data

    // A serial with a leading bit, one with leading zeros and an empty one.
    for serial in [Data([0xFF, 1]), Data([0, 0, 7]), Data([0, 0])] {
      let der = try SelfSignedCertificate.make(
        commonName: "Adafin", serial: serial, publicKey: publicKey
      ) { SecKeyCreateSignature(key, .rsaSignatureMessagePKCS1v15SHA256, $0 as CFData, &error)! as Data }

      guard let certificate = SecCertificateCreateWithData(nil, der as CFData) else {
        fatalError("not a certificate: \(der.base64EncodedString())")
      }
      precondition(SecCertificateCopySubjectSummary(certificate)! as String == "Adafin")
      let read = SecCertificateCopyKey(certificate).flatMap { SecKeyCopyExternalRepresentation($0, nil) }
      precondition(read as Data? == publicKey, "another key came back")
      let number = SecCertificateCopySerialNumberData(certificate, nil)! as Data
      let expected = Data(serial.drop { $0 == 0 })
      precondition(Data(number.drop { $0 == 0 }) == expected, "another serial came back")

      // Its own signature holds: trusted once it is its own anchor.
      var trust: SecTrust?
      SecTrustCreateWithCertificates(certificate, SecPolicyCreateBasicX509(), &trust)
      SecTrustSetAnchorCertificates(trust!, [certificate] as CFArray)
      var reason: CFError?
      precondition(SecTrustEvaluateWithError(trust!, &reason), String(describing: reason))
    }
    print("SelfSignedCertificate: ok")
  }
}
