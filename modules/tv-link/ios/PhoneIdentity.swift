import Foundation
import Security

/// What a TV knows this phone by: a key and its certificate, made once and kept in the keychain.
enum PhoneIdentity {
  private static let label = "com.kvaus.adafin.tv-link"
  private static let tag = Data(label.utf8)

  struct Failure: Error { let status: OSStatus }

  static func load() throws -> SecIdentity {
    if let identity = try find() { return identity }
    // Half of a pair is no use, and stands in the way of a new one.
    remove()
    try make()
    guard let identity = try find() else { throw Failure(status: errSecItemNotFound) }
    return identity
  }

  /// PKCS#1, as the Security framework exports it.
  static func publicKey(of identity: SecIdentity) throws -> Data {
    var certificate: SecCertificate?
    let status = SecIdentityCopyCertificate(identity, &certificate)
    guard let certificate, let key = publicKey(of: certificate) else { throw Failure(status: status) }
    return key
  }

  static func publicKey(of certificate: SecCertificate) -> Data? {
    SecCertificateCopyKey(certificate).flatMap { SecKeyCopyExternalRepresentation($0, nil) as Data? }
  }

  private static func find() throws -> SecIdentity? {
    var found: CFTypeRef?
    let status = SecItemCopyMatching(
      [
        kSecClass: kSecClassIdentity,
        kSecAttrLabel: label,
        kSecReturnRef: true,
      ] as CFDictionary, &found)
    if status == errSecItemNotFound { return nil }
    guard status == errSecSuccess, let found, CFGetTypeID(found) == SecIdentityGetTypeID() else {
      throw Failure(status: status)
    }
    return (found as! SecIdentity)
  }

  private static func remove() {
    SecItemDelete([kSecClass: kSecClassCertificate, kSecAttrLabel: label] as CFDictionary)
    SecItemDelete([kSecClass: kSecClassKey, kSecAttrApplicationTag: tag] as CFDictionary)
  }

  private static func make() throws {
    var error: Unmanaged<CFError>?
    guard
      let key = SecKeyCreateRandomKey(
        [
          kSecAttrKeyType: kSecAttrKeyTypeRSA,
          kSecAttrKeySizeInBits: 2048,
          kSecPrivateKeyAttrs: [
            kSecAttrIsPermanent: true,
            kSecAttrApplicationTag: tag,
            kSecAttrLabel: label,
            // Stays off backups: another phone pairs by itself.
            kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
          ] as [CFString: Any],
        ] as [CFString: Any] as CFDictionary, &error),
      let publicKey = SecKeyCopyPublicKey(key),
      let exported = SecKeyCopyExternalRepresentation(publicKey, &error) as Data?
    else { throw error?.takeRetainedValue() ?? Failure(status: errSecInternalError) }

    let der = try SelfSignedCertificate.make(
      commonName: "Adafin",
      serial: withUnsafeBytes(of: UUID().uuid) { Data($0) },
      publicKey: exported
    ) { body in
      guard
        let signature = SecKeyCreateSignature(
          key, .rsaSignatureMessagePKCS1v15SHA256, body as CFData, &error) as Data?
      else { throw error?.takeRetainedValue() ?? Failure(status: errSecInternalError) }
      return signature
    }
    guard let certificate = SecCertificateCreateWithData(nil, der as CFData) else {
      throw Failure(status: errSecDecode)
    }
    let status = SecItemAdd(
      [
        kSecClass: kSecClassCertificate,
        kSecValueRef: certificate,
        kSecAttrLabel: label,
        kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
      ] as CFDictionary, nil)
    guard status == errSecSuccess else { throw Failure(status: status) }
  }
}
