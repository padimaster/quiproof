# Ecuadorian eID Card Reading - Quick Reference

## Current Status

✅ **Working**: Passport reading with BAC authentication  
❌ **Not Working**: Ecuadorian eID card reading  
🔍 **Status**: Research phase

## Key Findings from Research

### Ecuadorian eID Card Characteristics
- **Chip**: NXP SmartMX2 with JCOP OS
- **Standard**: ISO/IEC 7816 compliant
- **Communication**: Contactless NFC (ISO 14443)
- **Issued By**: Registro Civil (Civil Registry)

### Critical Questions (Need Answers)

1. **MRZ Availability**: Does Ecuadorian eID have MRZ?
   - ✅ If YES → Can use existing BAC authentication
   - ❌ If NO → Need CAN or PACE authentication

2. **AID (Application Identifier)**: What AID does it use?
   - Passport AID: `A0 00 00 02 47 10 01`
   - eID may use different AID

3. **Authentication Method**: What's required?
   - BAC (Basic Access Control) - if MRZ available
   - CAN (Card Access Number) - 6-digit printed number
   - PACE (Password Authenticated Connection Establishment)

4. **Data Structure**: Does it follow ICAO 9303?
   - Same as passport (DG1, DG2, etc.)?
   - Different file structure?

## Immediate Action Items

### 1. Review Documentation (30 min)
```bash
# Review ICAO 9303 documentation
open documentation/9303_p10_cons_en.pdf  # Part 10: Logical Data Structure
open documentation/9303_p11_cons_en.pdf  # Part 11: Security Mechanisms
```
**Look for**:
- eID card specifications
- PACE protocol details
- CAN authentication
- Differences from passport structure

### 2. Internet Research (1-2 hours)
**Search for**:
- "Ecuador eID card technical specifications"
- "Ecuador Registro Civil eID AID application identifier"
- "Ecuador eID card PACE CAN authentication"
- "Ecuador eID card file structure ICAO 9303"

**Check**:
- Official Registro Civil documentation
- Technical forums (Stack Overflow, GitHub)
- Open-source eID card reading projects

### 3. Test Current Implementation (30 min)
**If you have an Ecuadorian eID card**:
1. Try current passport reading flow
2. Check what AID is returned
3. Check if MRZ is available
4. Document error messages
5. Check ATR (Answer To Reset) response

### 4. Code Analysis (1 hour)
**Review these files**:
- `android/app/src/main/java/com/padimaster/app/passport/features/authentication/BacAuthenticator.kt`
- `android/app/src/main/java/com/padimaster/app/passport/core/constants/ApduConstants.kt`
- `android/app/src/main/java/com/padimaster/app/passport/core/nfc/NfcTagReader.kt`

**Understand**:
- How AID selection works
- How BAC authentication works
- How data groups are read

## Implementation Strategy

### Option A: eID Card Has MRZ (Easiest)
1. Use existing BAC authentication
2. May need different AID selection
3. Same data group structure
4. **Estimated Time**: 2-4 hours

### Option B: eID Card Uses CAN (Medium)
1. Implement CAN authentication
2. User inputs 6-digit CAN
3. Similar to BAC but with CAN
4. **Estimated Time**: 1-2 days

### Option C: eID Card Uses PACE (Complex)
1. Implement PACE protocol
2. More complex than BAC
3. May need additional libraries
4. **Estimated Time**: 3-5 days

### Option D: Different File Structure (Most Complex)
1. Implement custom file reading
2. Parse different data groups
3. May need reverse engineering
4. **Estimated Time**: 1-2 weeks

## Code Locations

### Current Passport Implementation
```
android/app/src/main/java/com/padimaster/app/
├── PassportReaderModuleRefactored.kt    # Main React Native bridge
├── passport/
│   ├── features/
│   │   ├── PassportOrchestrator.kt      # Coordinates reading
│   │   ├── authentication/
│   │   │   └── BacAuthenticator.kt     # BAC authentication
│   │   └── reading/
│   │       └── DataGroupReader.kt       # Reads DG1, SOD
│   ├── core/
│   │   ├── nfc/
│   │   │   ├── NfcConnectionManager.kt # NFC connection
│   │   │   └── NfcTagReader.kt         # Tag reading
│   │   └── constants/
│   │       └── ApduConstants.kt        # APDU constants
│   └── domain/
│       └── models/                      # Domain models
```

### Where to Add eID Support
1. **Document Type Detection**: `NfcTagReader.kt` or new `DocumentTypeDetector.kt`
2. **Authentication**: New `CanAuthenticator.kt` or `PaceAuthenticator.kt`
3. **Data Reading**: New `EcuadorEidReader.kt` or extend `DataGroupReader.kt`
4. **Orchestration**: Extend `PassportOrchestrator.kt` or create `EidOrchestrator.kt`

## Testing Checklist

- [ ] Can detect eID card vs passport
- [ ] Can select correct AID
- [ ] Can authenticate (BAC/CAN/PACE)
- [ ] Can read personal information
- [ ] Can read biometric data
- [ ] Error handling works correctly
- [ ] Passport reading still works
- [ ] UI supports eID card input

## Useful Commands

### Check Current Implementation
```bash
# Search for AID usage
grep -r "A0 00 00 02 47 10 01" android/

# Search for BAC implementation
grep -r "doBAC" android/

# Search for file identifiers
grep -r "EF_COM\|DG1\|DG2" android/
```

### Test NFC Reading
```bash
# Run app and check logs
adb logcat | grep -i "PassportReader\|NFC\|BAC\|AID"
```

## Resources

### Documentation
- ICAO 9303 Part 10: Logical Data Structure
- ICAO 9303 Part 11: Security Mechanisms
- ISO/IEC 7816: Smart Card Standard
- ISO/IEC 14443: NFC Standard

### Libraries
- JMRTD: Java library for eMRTD (passport/eID) reading
- Current implementation uses JMRTD's `PassportService`

### Online Resources
- [JMRTD GitHub](https://github.com/martinpaljak/jmrtd)
- [ICAO 9303 Standard](https://www.icao.int/publications/pages/publication.aspx?docnum=9303)
- Ecuador Registro Civil (official website - to be checked)

## Next Steps Priority

1. **HIGH**: Review ICAO 9303 PDFs
2. **HIGH**: Internet research on Ecuador eID specs
3. **MEDIUM**: Test with actual eID card (if available)
4. **MEDIUM**: Implement document type detection
5. **LOW**: Implement authentication strategies

---

**Quick Start**: Begin with reviewing the ICAO 9303 documentation and searching online for Ecuador-specific eID card technical specifications.

