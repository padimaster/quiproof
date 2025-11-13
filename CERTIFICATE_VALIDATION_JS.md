# Certificate Chain Validation in JavaScript

## Overview

Certificate chain validation is now performed in the frontend (JavaScript) instead of Kotlin. This allows for:
- ✅ Easier updates without rebuilding the app
- ✅ Better debugging and logging
- ✅ More flexible validation logic
- ✅ Ability to use JavaScript crypto libraries

## Data Available in Frontend

When passport data is received, you'll have access to:

```typescript
interface PassportData {
  // ... other fields ...
  
  // Certificate data for validation
  certificates: string[];           // Array of base64-encoded DSC certificates
  eContent: string;                  // Base64-encoded SOD eContent (for signature verification)
  dataGroupHashes: { [dgNumber: string]: string }; // Data group hashes (base64)
  
  // Security info
  signatureAlgorithm: string;        // e.g., "SHA256withRSA"
  digestAlgorithm: string;           // e.g., "SHA256"
  
  // Passive auth results (from Kotlin)
  passiveAuth: {
    success: boolean;
    dataGroupHashesValid: boolean;
    certificateChainValid: null;     // null = needs validation in JS
    signatureValid: boolean;
    errors: string[];
  };
}
```

## Implementation Steps

### 1. Install Required Libraries

```bash
npm install node-forge @peculiar/x509
# or
yarn add node-forge @peculiar/x509
```

**Alternative libraries:**
- `node-forge` - Full-featured crypto library
- `@peculiar/x509` - X.509 certificate parsing
- `asn1js` + `pkijs` - ASN.1 and PKI support

### 2. Load Master List

Download the ICAO Master List from https://pkddownloadsg.icao.int/ and place it in your app's assets or fetch it at runtime.

**Option A: Bundle in App**
```typescript
// Load master list from assets
import masterListLDIF from './assets/masterList.ldif';
```

**Option B: Fetch at Runtime**
```typescript
const masterListLDIF = await fetch('https://your-cdn.com/masterList.ldif')
  .then(res => res.text());
```

### 3. Parse Master List (LDIF Format)

```typescript
import { parseLDIF } from './utils/ldif-parser';

interface CSCACertificate {
  countryCode: string;
  certificate: X509Certificate; // or forge certificate object
}

function parseMasterList(ldifContent: string): CSCACertificate[] {
  const entries = parseLDIF(ldifContent);
  const cscas: CSCACertificate[] = [];
  
  for (const entry of entries) {
    if (entry.dn && entry.userCertificate) {
      const countryMatch = entry.dn.match(/C=([A-Z]{3})/);
      const countryCode = countryMatch ? countryMatch[1] : 'UNKNOWN';
      
      // Parse certificate from base64
      const certBytes = base64ToBytes(entry.userCertificate);
      const cert = forge.pki.certificateFromAsn1(
        forge.asn1.fromDer(certBytes)
      );
      
      cscas.push({
        countryCode,
        certificate: cert
      });
    }
  }
  
  return cscas;
}
```

### 4. Validate Certificate Chain

```typescript
import * as forge from 'node-forge';

interface ValidationResult {
  success: boolean;
  errors: string[];
  certificateChainValid: boolean;
}

async function validateCertificateChain(
  dscCertificates: string[],        // Base64 certificates from passport
  masterList: CSCACertificate[]      // Parsed master list
): Promise<ValidationResult> {
  const errors: string[] = [];
  
  try {
    // Parse DSC certificates
    const dscCerts = dscCertificates.map(certBase64 => {
      const certBytes = base64ToBytes(certBase64);
      return forge.pki.certificateFromAsn1(
        forge.asn1.fromDer(certBytes)
      );
    });
    
    // For each DSC certificate, find its issuer in master list
    for (const dscCert of dscCerts) {
      // Check certificate validity period
      if (!dscCert.validity.notBefore || !dscCert.validity.notAfter) {
        errors.push('Certificate missing validity period');
        continue;
      }
      
      const now = new Date();
      if (now < dscCert.validity.notBefore) {
        errors.push('Certificate not yet valid');
      }
      if (now > dscCert.validity.notAfter) {
        errors.push('Certificate expired');
      }
      
      // Find issuer in master list
      const issuer = dscCert.issuer.getField('CN') || 
                     dscCert.issuer.getField('C');
      
      const cscaCert = masterList.find(csca => {
        // Match by subject or country code
        return csca.certificate.subject.getField('CN') === issuer ||
               csca.countryCode === extractCountryCode(dscCert.issuer);
      });
      
      if (!cscaCert) {
        errors.push(`CSCA certificate not found for issuer: ${issuer}`);
        continue;
      }
      
      // Verify signature
      const cscaPubKey = cscaCert.certificate.publicKey;
      const verified = cscaPubKey.verify(
        dscCert.tbsCertificate,
        dscCert.signature
      );
      
      if (!verified) {
        errors.push(`Certificate signature verification failed for: ${issuer}`);
      }
    }
    
    return {
      success: errors.length === 0,
      errors,
      certificateChainValid: errors.length === 0
    };
    
  } catch (error) {
    return {
      success: false,
      errors: [`Certificate chain validation error: ${error.message}`],
      certificateChainValid: false
    };
  }
}
```

### 5. Complete Validation Function

```typescript
async function performCertificateValidation(
  passportData: PassportData,
  masterListLDIF: string
): Promise<PassportValidationResult> {
  const result = {
    ...passportData.passiveAuth,
    certificateChainValid: null as boolean | null
  };
  
  try {
    // Parse master list
    const masterList = parseMasterList(masterListLDIF);
    console.log(`Loaded ${masterList.length} CSCA certificates from master list`);
    
    // Validate certificate chain
    const chainResult = await validateCertificateChain(
      passportData.certificates,
      masterList
    );
    
    result.certificateChainValid = chainResult.certificateChainValid;
    result.errors = [...result.errors, ...chainResult.errors];
    result.success = result.dataGroupHashesValid && 
                     result.signatureValid && 
                     result.certificateChainValid;
    
    return result;
    
  } catch (error) {
    result.errors.push(`Certificate validation failed: ${error.message}`);
    result.certificateChainValid = false;
    result.success = false;
    return result;
  }
}
```

### 6. Integration in React Component

```typescript
import { useEffect, useState } from 'react';
import masterListLDIF from './assets/masterList.ldif';

function PassportScreen() {
  const [passportData, setPassportData] = useState<PassportData | null>(null);
  const [validationResult, setValidationResult] = useState(null);
  
  useEffect(() => {
    if (passportData && passportData.passiveAuth?.certificateChainValid === null) {
      // Perform certificate chain validation
      performCertificateValidation(passportData, masterListLDIF)
        .then(result => {
          setValidationResult(result);
          console.log('Certificate validation complete:', result);
        })
        .catch(error => {
          console.error('Certificate validation error:', error);
        });
    }
  }, [passportData]);
  
  // ... rest of component
}
```

## Helper Functions

### Base64 to Bytes

```typescript
function base64ToBytes(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}
```

### Extract Country Code

```typescript
function extractCountryCode(dn: string): string | null {
  const match = dn.match(/C=([A-Z]{3})/);
  return match ? match[1] : null;
}
```

### LDIF Parser (Simple)

```typescript
function parseLDIF(ldifContent: string): Array<{ dn: string; userCertificate?: string }> {
  const entries: Array<{ dn: string; userCertificate?: string }> = [];
  const lines = ldifContent.split('\n');
  
  let currentEntry: any = {};
  
  for (const line of lines) {
    const trimmed = line.trim();
    
    if (trimmed.startsWith('dn:') || trimmed.startsWith('DN:')) {
      if (currentEntry.dn) {
        entries.push(currentEntry);
      }
      currentEntry = { dn: trimmed.substring(3).trim() };
    } else if (trimmed.startsWith('userCertificate::') || 
               trimmed.startsWith('cACertificate::')) {
      const base64 = trimmed.substring(trimmed.indexOf(':') + 2).trim();
      currentEntry.userCertificate = base64;
    } else if (trimmed && !trimmed.startsWith('#') && currentEntry.userCertificate) {
      // Continuation of base64
      currentEntry.userCertificate += trimmed;
    }
  }
  
  if (currentEntry.dn) {
    entries.push(currentEntry);
  }
  
  return entries;
}
```

## Testing

### Test with Sample Data

```typescript
// Mock passport data
const mockPassportData: PassportData = {
  certificates: [
    'MIIBvjCCAWOgAwIBAgIQ...', // Base64 DSC certificate
  ],
  eContent: 'MIIDXTCCAkWgAwIBAgIQ...',
  dataGroupHashes: {
    '1': 'abc123...', // DG1 hash
    '2': 'def456...', // DG2 hash
  },
  passiveAuth: {
    success: true,
    dataGroupHashesValid: true,
    certificateChainValid: null, // Needs validation
    signatureValid: true,
    errors: []
  }
};

// Test validation
const result = await performCertificateValidation(
  mockPassportData,
  masterListLDIF
);
console.log('Validation result:', result);
```

## Error Handling

```typescript
try {
  const result = await performCertificateValidation(passportData, masterListLDIF);
  
  if (!result.certificateChainValid) {
    console.warn('Certificate chain validation failed:', result.errors);
    // Show warning to user
  }
} catch (error) {
  console.error('Certificate validation exception:', error);
  // Handle gracefully - show error or fallback
}
```

## Performance Considerations

1. **Cache Master List**: Parse once and reuse
2. **Lazy Loading**: Only validate when needed
3. **Background Processing**: Use Web Workers for heavy validation
4. **Progressive Validation**: Show partial results as validation progresses

## Security Notes

⚠️ **Important:**
- Master List must be verified (check signature if available)
- Use HTTPS when fetching master list
- Validate certificate expiration dates
- Check certificate revocation if possible (CRL/OCSP)

## Resources

- **node-forge**: https://github.com/digitalbazaar/forge
- **@peculiar/x509**: https://github.com/PeculiarVentures/x509
- **ICAO PKD**: https://pkddownloadsg.icao.int/
- **ICAO Doc 9303**: https://www.icao.int/publications/pages/publication.aspx?docnum=9303

