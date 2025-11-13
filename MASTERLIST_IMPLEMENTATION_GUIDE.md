# Master List Implementation Guide

## Overview
The Master List is a critical component for **Certificate Chain Validation** in passport authentication. It contains trusted Country Signing Certificate Authority (CSCA) certificates from ICAO member states.

## What is Certificate Chain Validation?

When reading a passport, the chip contains:
1. **Data Groups (DG1, DG2, etc.)** - Actual passport data
2. **SOD (Security Object Document)** - Contains hashes of all data groups
3. **Document Signing Certificate (DSC)** - Signs the SOD
4. **Country Signing CA (CSCA)** - Signs the DSC (root of trust)

The validation chain:
```
Passport Data → SOD Hashes → DSC Signature → CSCA Certificate
                                                    ↑
                                                Master List
```

## Current Implementation Status

✅ **Working:**
- Data Group Hash Validation (DG1, DG2 vs SOD)
- Digital Signature Verification (SOD signature)
- Basic passive authentication

⚠️ **Not Implemented:**
- Certificate Chain Validation (requires Master List)

## Implementation Options

### Option 1: ICAO PKD Master List (Recommended for Production)

#### **Source**
- Website: https://pkddownloadsg.icao.int/
- Access: Requires registration (free for participating states)
- File Format: ASN.1 encoded LDIF
- Update Frequency: Quarterly
- File Size: ~5-10 MB

#### **Registration Process**
1. Visit ICAO PKD Portal
2. Register with your organization details
3. Request access to Master List downloads
4. Download latest Master List file

#### **Implementation Steps**

1. **Download and Place Master List:**
```bash
# Place the file in Android assets
android/app/src/main/assets/masterList
```

2. **Verify Current Code:**
Your implementation already supports master list loading!

```kotlin
// In DataGroupReader.kt (lines 333-362)
if (context != null) {
    try {
        // Load master list from assets
        val masterListInputStream = context.assets.open("masterList")
        val masterList = MasterListFactory.getInstance()
            .parseMasterList(masterListInputStream)
        
        // Add CSCA certificates to keystore
        masterList.forEach { cert ->
            keystore.setCertificateEntry("CSCA_${cert.subjectX500Principal.name}", cert)
        }
        
        // Validate certificate path
        val certPath = cf.generateCertPath(listOf(docSigningCert))
        val pkixParams = PKIXParameters(keystore)
        pkixParams.isRevocationEnabled = false
        
        val certPathValidator = CertPathValidator.getInstance("PKIX")
        certPathValidator.validate(certPath, pkixParams)
        
        certificateChainValid = true
    } catch (e: FileNotFoundException) {
        errors.add("Certificate chain validation failed: masterList not found")
    }
}
```

3. **No Code Changes Needed!**
   - Implementation already in place
   - Just add the `masterList` file to assets
   - Rebuild the app

#### **Pros:**
- ✅ Complete certificate chain validation
- ✅ Trusted by all ICAO member states
- ✅ Regular updates with new/revoked certificates
- ✅ Production-ready

#### **Cons:**
- ⚠️ Requires ICAO registration
- ⚠️ Large file size (~5-10 MB)
- ⚠️ Needs quarterly updates

---

### Option 2: Individual Country CSCAs (Recommended for Development)

Instead of a full master list, load specific country certificates.

#### **Implementation Steps**

1. **Download Country Certificates:**
   - Visit your country's passport authority website
   - Download CSCA certificate (usually .cer, .pem, or .der format)
   - Example for Ecuador: Look for "Certificado CSCA" from Registro Civil

2. **Create Assets Structure:**
```bash
mkdir -p android/app/src/main/assets/csca/
# Place country certificates here:
# android/app/src/main/assets/csca/ECU.cer
# android/app/src/main/assets/csca/USA.cer
# android/app/src/main/assets/csca/CAN.cer
```

3. **Modify DataGroupReader.kt:**

```kotlin
// Replace masterList loading (line 335) with:
if (context != null) {
    try {
        // Load specific country CSCA
        val countryCode = sodFile.issuerX500Principal.name
            .split(",")
            .find { it.trim().startsWith("C=") }
            ?.substringAfter("C=")
            ?.trim() ?: "UNKNOWN"
        
        val cscaInputStream = context.assets.open("csca/${countryCode}.cer")
        val cert = cf.generateCertificate(cscaInputStream) as X509Certificate
        keystore.setCertificateEntry("CSCA_${countryCode}", cert)
        
        // Validate certificate path
        val certPath = cf.generateCertPath(listOf(docSigningCert))
        val pkixParams = PKIXParameters(keystore)
        pkixParams.isRevocationEnabled = false
        
        val certPathValidator = CertPathValidator.getInstance("PKIX")
        certPathValidator.validate(certPath, pkixParams)
        
        certificateChainValid = true
    } catch (e: FileNotFoundException) {
        errors.add("CSCA certificate not found for country: ${countryCode}")
    }
}
```

#### **Pros:**
- ✅ Small file size (few KB per certificate)
- ✅ Fast validation
- ✅ No ICAO registration needed
- ✅ Easy to obtain from national authorities

#### **Cons:**
- ⚠️ Need certificates for each country you want to support
- ⚠️ Manual maintenance per country
- ⚠️ May miss certificate updates

---

### Option 3: Skip Certificate Chain (Testing Only)

For development/testing environments where you trust the passport but don't have certificates.

#### **Current Behavior:**
Your app already handles this gracefully!

```kotlin
// If context is null or masterList not found:
certificateChainValid = false  // Marked as not validated
// But continues with hash and signature verification
```

#### **Frontend Display:**
Shows ⚠️ (warning) instead of ✓ for certificate chain:

```
🔒 Passive Authentication Results:
  ✓ Data Group Hashes
  ✓ Digital Signature
  ⚠ Certificate Chain  <-- Warning, not verified
```

#### **When to Use:**
- ✅ Development/testing
- ✅ Internal tools
- ✅ Proof of concept

#### **When NOT to Use:**
- ❌ Production apps
- ❌ Security-critical applications
- ❌ Compliance requirements

---

## Recommended Approach

### **For Production:**
1. Register with ICAO PKD
2. Download Master List
3. Place in `android/app/src/main/assets/masterList`
4. Set up quarterly update process
5. No code changes needed!

### **For Development:**
1. Continue with current implementation
2. Certificate chain shows ⚠️ (not an error, just not verified)
3. Hash and signature validation still work
4. Test with your own passport

### **For Testing Specific Countries:**
1. Download individual country CSCAs
2. Place in `android/app/src/main/assets/csca/`
3. Modify code to load per-country certificates
4. Good for apps targeting specific regions

---

## File Locations

```
android/app/src/main/assets/
├── masterList                    # Full ICAO Master List (Option 1)
└── csca/                         # Individual country certificates (Option 2)
    ├── ECU.cer                   # Ecuador
    ├── USA.cer                   # United States
    ├── CAN.cer                   # Canada
    └── [other countries].cer
```

---

## Testing Certificate Chain Validation

### **With Master List:**
```bash
# 1. Add masterList to assets
cp masterList android/app/src/main/assets/

# 2. Rebuild
cd android && ./gradlew clean assembleDebugOptimized

# 3. Test - Should see:
✓ Data Group Hashes
✓ Digital Signature
✓ Certificate Chain  <-- Now verified!
```

### **Without Master List (Current State):**
```bash
# Test - Should see:
✓ Data Group Hashes
✓ Digital Signature
⚠ Certificate Chain  <-- Warning shown
```

---

## Security Considerations

1. **Master List Updates:**
   - Certificates expire and get revoked
   - Update Master List quarterly
   - Old certificates may cause validation failures

2. **Certificate Revocation:**
   - Current implementation disables revocation checking (`isRevocationEnabled = false`)
   - For high-security apps, implement CRL/OCSP checking

3. **Trust Anchor:**
   - Master List IS your root of trust
   - Verify authenticity of downloaded Master List
   - Use HTTPS when downloading

4. **Offline Operation:**
   - Master List bundled in app (works offline)
   - No network required for validation
   - Trade-off: may have outdated certificates

---

## Troubleshooting

### **Error: "masterList not found"**
- Solution: Add file to `android/app/src/main/assets/masterList`
- Or: Use Option 2 (individual CSCAs)

### **Error: "Certificate chain validation failed"**
- Check: Master List is up-to-date
- Check: Passport DSC is signed by a known CSCA
- Check: File format is correct (ASN.1 encoded)

### **Warning: "Certificate Chain: ⚠ Not Verified"**
- This is expected if you haven't added Master List
- Not an error - other validations still work
- Add Master List to remove warning

---

## Resources

- **ICAO PKD Portal:** https://pkddownloadsg.icao.int/
- **ICAO Doc 9303:** https://www.icao.int/publications/pages/publication.aspx?docnum=9303
- **JMRTD Library:** https://jmrtd.org/
- **Master List Format:** LDIF with X.509 certificates

---

## Summary

| Aspect | Option 1: Master List | Option 2: Per-Country | Option 3: Skip |
|--------|----------------------|----------------------|----------------|
| **Setup Complexity** | Medium | Low | None |
| **File Size** | Large (~10MB) | Small (~5KB each) | None |
| **Coverage** | All countries | Selected countries | None |
| **Production Ready** | ✅ Yes | ⚠️ Limited | ❌ No |
| **Registration Required** | ✅ Yes (ICAO) | ❌ No | ❌ No |
| **Current Implementation** | ✅ Ready | ⚠️ Needs code change | ✅ Working |

**Recommendation:** Continue testing with Option 3, implement Option 1 before production release.

