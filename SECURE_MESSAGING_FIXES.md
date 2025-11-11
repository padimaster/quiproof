# Secure Messaging 69 88 Error - Analysis and Fixes

## Problem
After successful BAC authentication, the SELECT FILE command was failing with error `69 88` (SM data objects incorrect).

## Error Code 69 88 Meaning
- **ISO 7816-4**: "SM data objects incorrect" or "Referenced data not usable"
- This indicates the secure messaging format is incorrect, even though BAC succeeded

## Root Causes Identified

### 0. **SSC Synchronization Bug** (CRITICAL FIX - NEW!)
**Problem**: SSC (Send Sequence Counter) was being incremented even for ERROR responses
- When a command fails, the chip doesn't increment its SSC
- But our code was incrementing SSC regardless of success/failure
- This caused SSC desynchronization between reader and chip
- Result: First error is `69 88`, second error is `69 82` (security status not satisfied)

**Solution**: Only increment SSC for successful responses (SW=90 00)
```typescript
// Check for error BEFORE incrementing SSC
if (sw1 !== 0x90 || sw2 !== 0x00) {
  return { data: null, sw1, sw2 };  // Don't increment on error!
}
this.incrementSSC();  // Only increment on success
```

**Why this matters**: Per ICAO 9303 spec, SSC increments before command and after successful response only. Incrementing on errors breaks the security protocol.

### 1. **DO'97 (Le) Should Not Be Included in SELECT FILE** (PRIMARY FIX - Updated)
**Problem**: Including Le (expected length) as DO'97 in SELECT FILE command
- Many ePassport implementations expect SELECT FILE to be a **Case 3 APDU** (command with data, NO response expected)
- Including DO'97 causes `69 88` error because the chip doesn't expect response data in SELECT FILE
- The file information (FCI/FCP) is not returned in the SELECT response with secure messaging

**Solution**: Remove Le parameter entirely from SELECT FILE
- Send SELECT FILE without DO'97
- Structure: DO'87 (encrypted file ID) + DO'8E (MAC) only
- Use P2=0x0C (which tells the chip about FCI, but doesn't request it in response)

### 2. **DO'97 and Le Field Handling** (RELATED FIX)
**Problem**: When DO'97 is used (for commands like READ BINARY), need proper handling
- DO'97 is the proper way to encode expected response length in secure messaging
- Adding an additional Le=0x00 at the end when DO'97 is present creates redundancy

**Solution**: 
- When Le is specified, wrap it in DO'97 data object
- Don't add redundant Le byte at the end when DO'97 is present
- For SELECT FILE: omit Le entirely (no DO'97)

## Changes Made

### File: `utils/data-groups.ts`

```typescript
// OLD (with DO'97):
const selectFileCommand = session.buildSecureCommand(
  0x00, // CLA
  0xA4, // INS (SELECT FILE)
  0x02, // P1 (select EF by file identifier)
  0x0C, // P2 (first or only occurrence, return FCI)
  fileIdBytes, // File ID (2 bytes)
  0x00 // Le = 256 (caused 69 88 error!)
);

// NEW (without Le/DO'97):
const selectFileCommand = session.buildSecureCommand(
  0x00, // CLA
  0xA4, // INS (SELECT FILE)
  0x02, // P1 (select EF by file identifier)
  0x0C, // P2 (return FCI - but not in response)
  fileIdBytes // File ID (2 bytes) - NO Le parameter
);
```

### File: `utils/secure-messaging.ts`

**Change 1**: Fixed Le encoding in DO'97
```typescript
// More explicit handling of Le values
const leValue = le === 256 || le === 0 ? 0x00 : le;
do97 = new Uint8Array([0x97, 0x01, leValue]);
```

**Change 2**: Fixed redundant Le byte (CRITICAL FIX)
```typescript
// OLD:
const needsLeAtEnd = !do97; // Added Le=0x00 when no DO'97 - WRONG!

// NEW:
const needsLeAtEnd = false; // NEVER add Le outside DO'97 in secure messaging
```

**Why this matters**: The old code was adding `Le=0x00` at the end when DO'97 was absent, causing the `69 88` error. In secure messaging:
- If you want response data: use DO'97 (include le parameter)
- If you don't want response data: omit both DO'97 AND Le (no le parameter)
- There is NO case where you add Le outside of DO'97

## Expected Result
The protected APDU structure now correctly follows ICAO 9303:

**Before** (with unwanted Le byte at end):
```
0c a4 02 0c 15 870901e28f85c6ac7574f2 8e0845519f2413e3140a 00
                                                            ^^ Le byte - chip rejects!
Data: DO'87 (encrypted file ID) + DO'8E (MAC) + unwanted Le
```

**After** (true Case 3 APDU - no Le):
```
0c a4 02 0c 15 870901e28f85c6ac7574f2 8e0845519f2413e3140a
                                                         ^^^^ ends with DO'8E
Data: DO'87 (encrypted file ID) + DO'8E (MAC) only
```

The key difference: **No DO'97 and no Le byte at all for SELECT FILE commands**

## Testing Recommendations

1. **Test with current passport**: Should now work without DO'97
2. **If still fails with 69 88**:
   - Try P2=0x00 (no file control information)
   - Try P2=0x04 (FCP instead of FCI)
   - Verify MAC calculation is correct (check retail MAC implementation)

3. **If fails with different error code**:
   - `6A 82`: File not found - check file ID (should be 011E for EF.COM)
   - `69 85`: Conditions not satisfied - may need EAC for certain files
   - `6A 86`: Incorrect P1/P2 parameters
   - `90 00`: Success! File selected, proceed to READ BINARY

## Common Variations in ePassport Implementations

Different passport chips may require different approaches:

### SELECT FILE Command Variations:
- **Without Le (NO DO'97)**: Required by most implementations (recommended)
- **P2=0x0C**: Return FCI information (but not in secure response)
- **P2=0x04**: Return FCP template format
- **P2=0x00**: No file control information at all
- **With DO'97**: Very rare, most chips reject this with 69 88

### Key Insight:
**SELECT FILE with secure messaging is typically a Case 3 APDU** (command with data, no response data). The file information is not returned in the SELECT response itself.

## References

- ICAO 9303 Part 11: Section 9.8 (Secure Messaging)
- ISO 7816-4: Section 7.4 (SELECT FILE command)
- ISO 7816-4: Section 6 (Secure Messaging)

## Next Steps

If the error persists after these changes:
1. Try different P2 values (0x00, 0x04, 0x0C)
2. Verify MAC calculation is correct
3. Check SSC increment timing
4. Verify session key derivation
5. Test with known working passport readers/apps for comparison

