# Research and Implementation Plan: Ecuadorian Electronic ID Card Reading

## Executive Summary

This document outlines a comprehensive plan to research and implement support for reading Ecuadorian electronic ID cards (eID) using NFC technology. The current implementation supports passport reading via BAC authentication, and this plan extends that capability to Ecuadorian eID cards.

## 1. Research Phase

### 1.1 Understanding Ecuadorian eID Card Specifications

#### 1.1.1 Hardware Specifications
- **Chip Type**: NXP SmartMX2 secure microcontroller
- **Operating System**: JCOP (Java Card Operating System)
- **Communication**: Contactless NFC (ISO/IEC 14443 Type A/B)
- **Card Standard**: ISO/IEC 7816 compliant
- **Issued By**: Registro Civil (Civil Registry) of Ecuador

#### 1.1.2 Data Structure
- **Personal Information**: Full name, date of birth, place of birth, gender, marital status
- **Identification Number**: 10-digit unique identifier (Cédula number)
- **Biometric Data**: Photo, fingerprints, signature
- **Security Features**: Advanced security to prevent fraud

### 1.2 Key Differences from Passports

#### 1.2.1 Authentication Methods
- **Passports**: Use BAC (Basic Access Control) with MRZ data
- **Ecuadorian eID**: May use:
  - BAC (if MRZ is available on card)
  - PACE (Password Authenticated Connection Establishment) - more common for eID cards
  - CAN (Card Access Number) - 6-digit number printed on card
  - PIN-based authentication (for certain operations)

#### 1.2.2 Application Identifier (AID)
- **Passports**: Standard eMRTD AID: `A0 00 00 02 47 10 01`
- **Ecuadorian eID**: May use different AID or multiple AIDs
  - Need to research Ecuador-specific AID
  - May require selecting different applications for different data

#### 1.2.3 Data Groups Structure
- **Passports**: Follow ICAO 9303 standard (DG1, DG2, DG3, etc.)
- **Ecuadorian eID**: 
  - May follow ICAO 9303 (if travel document functionality exists)
  - May use different file structure
  - May have additional data groups specific to Ecuador

#### 1.2.4 MRZ Availability
- **Passports**: Always have MRZ on card surface and chip
- **Ecuadorian eID**: 
  - May or may not have MRZ
  - If no MRZ, BAC cannot be used
  - Alternative: Use CAN or PACE with other credentials

### 1.3 Research Tasks

#### Task 1: Review ICAO 9303 Documentation
- [ ] Review `9303_p10_cons_en.pdf` (Part 10: Logical Data Structure)
- [ ] Review `9303_p11_cons_en.pdf` (Part 11: Security Mechanisms)
- [ ] Identify sections relevant to eID cards vs passports
- [ ] Document differences in authentication and data access

#### Task 2: Internet Research
- [x] Research Ecuadorian eID card technical specifications
- [ ] Find official documentation from Registro Civil
- [ ] Research AID (Application Identifier) for Ecuadorian eID
- [ ] Research authentication methods (BAC, PACE, CAN)
- [ ] Find examples of successful eID card reading implementations
- [ ] Research file structure and data groups used

#### Task 3: Technical Specifications Research
- [ ] Determine if Ecuadorian eID uses:
  - Standard ICAO 9303 structure
  - Custom file structure
  - Multiple applications on chip
- [ ] Identify authentication requirements:
  - MRZ-based BAC
  - CAN-based authentication
  - PACE protocol
  - PIN requirements
- [ ] Document file identifiers (FIDs) used
- [ ] Document data group structure

#### Task 4: Library and SDK Research
- [ ] Evaluate JMRTD library compatibility with eID cards
- [ ] Research alternative libraries for eID card reading
- [ ] Check if PassportService can be adapted for eID cards
- [ ] Research PACE implementation libraries
- [ ] Evaluate open-source eID card reading projects

## 2. Implementation Phase

### 2.1 Architecture Considerations

#### 2.1.1 Current Architecture
The current implementation uses:
- `PassportOrchestrator`: Coordinates reading operations
- `BacAuthenticator`: Handles BAC authentication
- `DataGroupReader`: Reads data groups (DG1, SOD)
- `NfcConnectionManager`: Manages NFC connection
- `PassportService`: JMRTD service for passport operations

#### 2.1.2 Proposed Extensions
1. **Document Type Detection**
   - Detect if card is passport or eID card
   - Use AID selection response or card characteristics
   - Route to appropriate authentication method

2. **Authentication Abstraction**
   - Create `AuthenticationStrategy` interface
   - Implement `BacAuthenticationStrategy` (existing)
   - Implement `PaceAuthenticationStrategy` (new)
   - Implement `CanAuthenticationStrategy` (new)

3. **Data Reading Abstraction**
   - Create `DocumentReader` interface
   - Implement `PassportReader` (existing)
   - Implement `EcuadorEidReader` (new)

### 2.2 Implementation Tasks

#### Task 1: Document Type Detection
- [ ] Implement AID selection with multiple AIDs
- [ ] Detect card type based on AID response
- [ ] Fallback detection methods (file structure, ATR analysis)
- [ ] Add document type to domain models

#### Task 2: Authentication Strategy Pattern
- [ ] Create `AuthenticationStrategy` interface
- [ ] Refactor `BacAuthenticator` to implement interface
- [ ] Implement `PaceAuthenticator` (if PACE is required)
- [ ] Implement `CanAuthenticator` (if CAN is required)
- [ ] Create `AuthenticationStrategyFactory` to select strategy

#### Task 3: Ecuador eID Specific Implementation
- [ ] Create `EcuadorEidReader` class
- [ ] Implement Ecuador-specific file reading
- [ ] Handle different data group structure if needed
- [ ] Parse Ecuador-specific data fields

#### Task 4: React Native Bridge Updates
- [ ] Add document type parameter to methods
- [ ] Add CAN input field (if required)
- [ ] Update UI to support eID card reading
- [ ] Add document type detection events

#### Task 5: Error Handling
- [ ] Add specific error types for eID cards
- [ ] Improve error messages for authentication failures
- [ ] Handle cases where MRZ is not available
- [ ] Provide guidance for alternative authentication methods

## 3. Testing Phase

### 3.1 Test Scenarios

#### Scenario 1: eID Card with MRZ
- [ ] Test BAC authentication with MRZ data
- [ ] Verify data group reading
- [ ] Compare structure with passport

#### Scenario 2: eID Card without MRZ
- [ ] Test CAN-based authentication
- [ ] Test PACE authentication (if applicable)
- [ ] Verify alternative data access methods

#### Scenario 3: Multiple Applications
- [ ] Test selecting different AIDs
- [ ] Verify correct application selection
- [ ] Test reading data from multiple applications

#### Scenario 4: Compatibility
- [ ] Ensure passport reading still works
- [ ] Test automatic document type detection
- [ ] Verify fallback mechanisms

### 3.2 Test Data Requirements
- [ ] Obtain test Ecuadorian eID card (if possible)
- [ ] Document test card characteristics
- [ ] Create mock responses for testing
- [ ] Document expected data structure

## 4. Documentation Phase

### 4.1 Technical Documentation
- [ ] Document Ecuadorian eID card specifications found
- [ ] Document authentication methods used
- [ ] Document file structure and data groups
- [ ] Create architecture diagrams
- [ ] Document API changes

### 4.2 User Documentation
- [ ] Update user guide for eID card reading
- [ ] Document required information (MRZ, CAN, etc.)
- [ ] Create troubleshooting guide
- [ ] Document differences from passport reading

## 5. Implementation Priority

### Phase 1: Research (High Priority)
1. Review ICAO 9303 documentation
2. Internet research on Ecuadorian eID specifications
3. Determine authentication methods
4. Identify AID and file structure

### Phase 2: Basic Implementation (High Priority)
1. Document type detection
2. Support BAC authentication for eID cards (if MRZ available)
3. Basic data reading with existing structure
4. Test with available eID card

### Phase 3: Advanced Features (Medium Priority)
1. PACE authentication support (if required)
2. CAN authentication support (if required)
3. Ecuador-specific data parsing
4. Multiple application support

### Phase 4: Polish (Low Priority)
1. Error handling improvements
2. UI/UX enhancements
3. Performance optimization
4. Comprehensive testing

## 6. Key Questions to Answer

1. **Does Ecuadorian eID card have MRZ?**
   - If yes: Can use BAC authentication (easier)
   - If no: Need CAN or PACE authentication

2. **What AID does Ecuadorian eID use?**
   - Same as passport (A0 00 00 02 47 10 01)?
   - Different AID?
   - Multiple AIDs?

3. **What authentication method is required?**
   - BAC (if MRZ available)
   - CAN (6-digit number)
   - PACE (more complex)
   - Combination of methods?

4. **Does it follow ICAO 9303 structure?**
   - Same data groups as passport?
   - Different file identifiers?
   - Additional data groups?

5. **What data is available?**
   - Personal information
   - Biometric data (photo, fingerprints)
   - Security certificates
   - Additional Ecuador-specific data?

## 7. Resources

### 7.1 Documentation Files
- `documentation/9303_p10_cons_en.pdf` - ICAO 9303 Part 10
- `documentation/9303_p11_cons_en.pdf` - ICAO 9303 Part 11

### 7.2 Code References
- `android/app/src/main/java/com/padimaster/app/passport/` - Current passport implementation
- `src/utils/bac.ts` - BAC implementation
- `src/utils/data-groups.ts` - Data group reading
- `src/utils/secure-messaging.ts` - Secure messaging

### 7.3 External Resources
- JMRTD library documentation
- ISO/IEC 7816 standard
- ISO/IEC 14443 standard (NFC)
- Ecuador Registro Civil official documentation (to be found)

## 8. Next Steps

1. **Immediate Actions**:
   - [ ] Review ICAO 9303 PDFs in documentation folder
   - [ ] Search for Ecuador Registro Civil technical documentation
   - [ ] Research PACE protocol implementation
   - [ ] Test current implementation with eID card (if available)

2. **Short-term (1-2 weeks)**:
   - [ ] Complete research phase
   - [ ] Design authentication strategy pattern
   - [ ] Implement document type detection
   - [ ] Basic eID card support with BAC (if applicable)

3. **Medium-term (1 month)**:
   - [ ] Full authentication method support
   - [ ] Complete data reading implementation
   - [ ] Testing and bug fixes
   - [ ] Documentation updates

## 9. Risks and Mitigation

### Risk 1: No MRZ on eID Card
- **Mitigation**: Implement CAN or PACE authentication
- **Impact**: Requires additional development time

### Risk 2: Different File Structure
- **Mitigation**: Create flexible data reading system
- **Impact**: May require significant refactoring

### Risk 3: No Test Card Available
- **Mitigation**: Use mock responses and documentation
- **Impact**: Testing will be limited

### Risk 4: Proprietary or Non-Standard Implementation
- **Mitigation**: Research official documentation
- **Impact**: May require reverse engineering or official SDK

## 10. Success Criteria

- [ ] Successfully detect Ecuadorian eID card
- [ ] Successfully authenticate with card
- [ ] Successfully read personal information
- [ ] Successfully read biometric data (if available)
- [ ] Maintain compatibility with passport reading
- [ ] Provide clear error messages and user guidance
- [ ] Document all findings and implementation

---

**Document Version**: 1.0  
**Created**: 2024  
**Last Updated**: 2024

