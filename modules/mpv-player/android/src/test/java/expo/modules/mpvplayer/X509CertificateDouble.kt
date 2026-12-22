package expo.modules.mpvplayer

import java.math.BigInteger
import java.security.Principal
import java.security.PublicKey
import java.security.cert.X509Certificate
import java.util.Date

/** A real certificate with single answers a test overrides. */
internal open class X509CertificateDouble(private val real: X509Certificate) : X509Certificate() {
    override fun getEncoded(): ByteArray = real.encoded
    override fun verify(key: PublicKey) = real.verify(key)
    override fun verify(key: PublicKey, sigProvider: String) = real.verify(key, sigProvider)
    override fun toString() = real.toString()
    override fun getPublicKey(): PublicKey = real.publicKey
    override fun hasUnsupportedCriticalExtension() = real.hasUnsupportedCriticalExtension()
    override fun getCriticalExtensionOIDs(): Set<String>? = real.criticalExtensionOIDs
    override fun getNonCriticalExtensionOIDs(): Set<String>? = real.nonCriticalExtensionOIDs
    override fun getExtensionValue(oid: String): ByteArray? = real.getExtensionValue(oid)
    override fun checkValidity() = real.checkValidity()
    override fun checkValidity(date: Date) = real.checkValidity(date)
    override fun getVersion() = real.version
    override fun getSerialNumber(): BigInteger = real.serialNumber
    @Deprecated("Deprecated in Java")
    override fun getIssuerDN(): Principal = real.issuerX500Principal
    @Deprecated("Deprecated in Java")
    override fun getSubjectDN(): Principal = real.subjectX500Principal
    override fun getNotBefore(): Date = real.notBefore
    override fun getNotAfter(): Date = real.notAfter
    override fun getTBSCertificate(): ByteArray = real.tbsCertificate
    override fun getSignature(): ByteArray = real.signature
    override fun getSigAlgName(): String = real.sigAlgName
    override fun getSigAlgOID(): String = real.sigAlgOID
    override fun getSigAlgParams(): ByteArray? = real.sigAlgParams
    override fun getIssuerUniqueID(): BooleanArray? = real.issuerUniqueID
    override fun getSubjectUniqueID(): BooleanArray? = real.subjectUniqueID
    override fun getKeyUsage(): BooleanArray? = real.keyUsage
    override fun getBasicConstraints() = real.basicConstraints
}
