# ePassport Secure Messaging Debug Strategy

## Current Status
- ✅ BAC authentication: **SUCCESSFUL**
- ✅ Session keys derived: **CORRECT**
- ✅ SSC initialized: **CORRECT**
- ❌ SELECT FILE with secure messaging: **FAILING with 69 88**

## Error 69 88 Analysis
The error persists even after:
1. Removing DO'97 ✓
2. Removing Le byte ✓
3. Using P2=0x0C ✓

This suggests the issue might be in:
- MAC calculation
- Encryption implementation
- SSC increment timing
- P1/P2 parameter values
- File ID format

---

## Phase 1: Verify Basic Communication (No Secure Messaging)

### Test 1: Plain SELECT FILE (Before BAC)
**Goal**: Verify the chip responds to SELECT FILE without secure messaging

```typescript
// In nfc.tsx, BEFORE BAC authentication
async function testPlainSelectFile() {
  try {
    // Plain SELECT FILE for EF.COM
    const apdu = [0x00, 0xA4, 0x02, 0x0C, 0x02, 0x01, 0x1E, 0x00];
    console.log('Testing plain SELECT FILE (should fail with 69 82 - security not satisfied)');
    const response = await NfcManager.isoDepHandler.transceive(apdu);
    console.log('Response:', response.map(b => b.toString(16).padStart(2, '0')).join(' '));
  } catch (err) {
    console.log('Error:', err);
  }
}
```

**Expected Results**:
- `69 82` = Security status not satisfied (GOOD - means chip expects secure messaging)
- `90 00` = Success (BAD - means chip doesn't require BAC for this file)
- `6A 82` = File not found (BAD - wrong file ID)
- `6A 86` = Incorrect P1/P2 (BAD - wrong parameters)

---

## Phase 2: Test Different P1/P2 Combinations

### Test 2A: P1=0x02, P2=0x0C (Current)
```typescript
P1=0x02: Select by file identifier
P2=0x0C: First/only occurrence, return FCI
```

### Test 2B: P1=0x02, P2=0x04
```typescript
P1=0x02: Select by file identifier  
P2=0x04: Return FCP template
```

### Test 2C: P1=0x02, P2=0x00
```typescript
P1=0x02: Select by file identifier
P2=0x00: No response data requested
```

### Test 2D: P1=0x00, P2=0x0C
```typescript
P1=0x00: Select by file ID (short EF identifier)
P2=0x0C: First/only occurrence
```

**Implementation**:
```typescript
// In data-groups.ts, create a test function
export async function testSelectFileVariations(
  session: SecureMessagingSession,
  fileId: string
) {
  const fileIdBytes = hexToBytes(fileId);
  
  const variations = [
    { p1: 0x02, p2: 0x0C, desc: 'Select EF, return FCI' },
    { p1: 0x02, p2: 0x04, desc: 'Select EF, return FCP' },
    { p1: 0x02, p2: 0x00, desc: 'Select EF, no response' },
    { p1: 0x00, p2: 0x0C, desc: 'Select by short ID, FCI' },
  ];
  
  for (const v of variations) {
    console.log(`\n🧪 Testing P1=${v.p1.toString(16)} P2=${v.p2.toString(16)}: ${v.desc}`);
    try {
      const cmd = session.buildSecureCommand(0x00, 0xA4, v.p1, v.p2, fileIdBytes);
      const resp = await NfcManager.isoDepHandler.transceive(Array.from(cmd));
      const result = session.parseSecureResponse(new Uint8Array(resp));
      console.log(`✅ SW=${result.sw1.toString(16)} ${result.sw2.toString(16)}`);
      if (result.sw1 === 0x90) {
        console.log('🎉 SUCCESS with P1=' + v.p1.toString(16) + ' P2=' + v.p2.toString(16));
        return { p1: v.p1, p2: v.p2 };
      }
    } catch (err) {
      console.log(`❌ Failed: ${err}`);
    }
  }
  return null;
}
```

---

## Phase 3: Verify MAC Calculation with Known Test Vectors

### Test 3: Compare with ICAO 9303 Test Vectors

ICAO 9303 Part 11 provides test vectors. Let's verify our MAC calculation:

```typescript
// Add to crypto.ts for testing
export function testRetailMAC() {
  console.log('\n🧪 Testing Retail MAC Implementation');
  
  // ICAO 9303 Part 11 Test Vector (example)
  // You'll need to find official test vectors from ICAO doc
  const testKey = hexToBytes('0123456789ABCDEFFEDCBA9876543210');
  const testData = hexToBytes('1122334455667788');
  const expectedMAC = hexToBytes('EXPECTED_MAC_HERE'); // From ICAO doc
  
  const calculatedMAC = calculateCBCMAC(testKey, testData);
  
  console.log('Test Key:', bytesToHex(testKey));
  console.log('Test Data:', bytesToHex(testData));
  console.log('Expected MAC:', bytesToHex(expectedMAC));
  console.log('Calculated MAC:', bytesToHex(calculatedMAC));
  
  if (bytesToHex(calculatedMAC) === bytesToHex(expectedMAC)) {
    console.log('✅ MAC calculation CORRECT');
    return true;
  } else {
    console.log('❌ MAC calculation WRONG');
    return false;
  }
}
```

---

## Phase 4: Try Alternative File Selection Methods

### Test 4A: Select MF First, Then EF.COM
Some chips require selecting the Master File first:

```typescript
async function selectWithMF(session: SecureMessagingSession) {
  // Step 1: Select Master File (MF)
  console.log('Selecting Master File (MF) first...');
  const mfCmd = session.buildSecureCommand(
    0x00, 0xA4, 0x00, 0x0C,
    hexToBytes('3F00') // MF identifier
  );
  const mfResp = await NfcManager.isoDepHandler.transceive(Array.from(mfCmd));
  const mfResult = session.parseSecureResponse(new Uint8Array(mfResp));
  
  if (mfResult.sw1 !== 0x90) {
    throw new Error(`MF select failed: ${mfResult.sw1.toString(16)} ${mfResult.sw2.toString(16)}`);
  }
  
  // Step 2: Select DF (ePassport application)
  console.log('Selecting ePassport DF...');
  const dfCmd = session.buildSecureCommand(
    0x00, 0xA4, 0x01, 0x0C,
    hexToBytes('A0000002471001') // ePassport AID
  );
  const dfResp = await NfcManager.isoDepHandler.transceive(Array.from(dfCmd));
  const dfResult = session.parseSecureResponse(new Uint8Array(dfResp));
  
  if (dfResult.sw1 !== 0x90) {
    throw new Error(`DF select failed: ${dfResult.sw1.toString(16)} ${dfResult.sw2.toString(16)}`);
  }
  
  // Step 3: Select EF.COM
  console.log('Selecting EF.COM...');
  const efCmd = session.buildSecureCommand(
    0x00, 0xA4, 0x02, 0x0C,
    hexToBytes('011E')
  );
  const efResp = await NfcManager.isoDepHandler.transceive(Array.from(efCmd));
  return session.parseSecureResponse(new Uint8Array(efResp));
}
```

### Test 4B: Try Short File ID
```typescript
// Some chips use short FID (1 byte)
const shortFID = new Uint8Array([0x1E]); // Instead of 0x011E
```

---

## Phase 5: Skip SELECT FILE, Try Direct READ BINARY

### Test 5: READ BINARY Without SELECT FILE
Some implementations allow reading without explicit selection:

```typescript
async function tryDirectReadBinary(session: SecureMessagingSession) {
  console.log('Trying READ BINARY without SELECT FILE...');
  
  const readCmd = session.buildSecureCommand(
    0x00, 0xB0,
    0x00, 0x00, // Offset 0
    undefined,
    0x04 // Read 4 bytes (DO'97 with Le=0x04)
  );
  
  const resp = await NfcManager.isoDepHandler.transceive(Array.from(readCmd));
  const result = session.parseSecureResponse(new Uint8Array(resp));
  
  console.log(`Result: ${result.sw1.toString(16)} ${result.sw2.toString(16)}`);
  if (result.data) {
    console.log('Data:', bytesToHex(result.data));
  }
}
```

---

## Phase 6: Check for Passport-Specific Quirks

### Test 6: Identify Passport Chip Type
Different chip manufacturers have quirks:

```typescript
async function identifyChipType() {
  // Before BAC, try to get ATR (Answer To Reset)
  console.log('Chip ATR:', await NfcManager.getTag());
  
  // Try to identify manufacturer from responses
  // - Some chips require specific command sequences
  // - Some don't support certain P2 values
  // - Some require MF selection first
}
```

---

## Recommended Testing Order

### Quick Tests (Do First):

1. **Test P2 variations** (Phase 2) - Most likely fix
   - Try P2=0x00, P2=0x04, P2=0x0C
   - One of these often works

2. **Test plain SELECT before BAC** (Phase 1)
   - Confirms file ID and P1/P2 are valid

3. **Try different file IDs** (Phase 4B)
   - Maybe try DG1 (0x0101) instead of EF.COM (0x011E)

### Deep Debug (If Above Fails):

4. **Verify MAC calculation** (Phase 3)
   - Ensure crypto is correct

5. **Try MF selection first** (Phase 4A)
   - Some chips need proper navigation

6. **Skip SELECT entirely** (Phase 5)
   - Some implementations work differently

---

## Implementation: Create Test Mode

Add to `nfc.tsx`:

```typescript
// Add toggle for test mode
const [testMode, setTestMode] = useState(false);

async function runDiagnosticTests() {
  console.log('=== RUNNING DIAGNOSTIC TESTS ===\n');
  
  // Phase 1: Plain SELECT FILE
  console.log('--- PHASE 1: Plain SELECT FILE ---');
  await testPlainSelectFile();
  
  // Perform BAC...
  await performBACAuthentication();
  
  // Phase 2: P1/P2 Variations
  console.log('\n--- PHASE 2: P1/P2 Variations ---');
  const workingParams = await testSelectFileVariations(session, '011E');
  
  if (workingParams) {
    console.log(`\n✅ Found working parameters: P1=${workingParams.p1} P2=${workingParams.p2}`);
    // Use these parameters going forward
  } else {
    // Phase 5: Try without SELECT
    console.log('\n--- PHASE 5: Direct READ BINARY ---');
    await tryDirectReadBinary(session);
  }
}
```

---

## What to Try RIGHT NOW

Based on common issues, try these in order:

### Option 1: P2=0x00 (Most Common Fix)
```typescript
// In data-groups.ts
const selectFileCommand = session.buildSecureCommand(
  0x00, 0xA4, 0x02, 0x00,  // P2=0x00 instead of 0x0C
  fileIdBytes
);
```

### Option 2: Try DG1 Instead of EF.COM
```typescript
// In nfc.tsx, skip EF.COM and go straight to DG1
console.log('📋 Reading DG1 (MRZ data)...');
const dg1Data = await readBinaryFile(secureSession, '0101');
```

### Option 3: Add READ BINARY with DO'97
Make sure READ BINARY commands include DO'97:

```typescript
// In data-groups.ts, line 61-67
const readCommand = session.buildSecureCommand(
  0x00, 0xB0,
  (offset >> 8) & 0xFF,
  offset & 0xFF,
  undefined,
  maxChunkSize // This creates DO'97 - make sure it's there!
);
```

---

## Next Steps

1. **Try P2=0x00 immediately** - simplest fix
2. **If that fails, implement Phase 2 testing** - test all P1/P2 combos
3. **Share results** - we'll analyze which combination works
4. **Update code** with working parameters

Would you like me to implement any of these test functions?

