/**
 * MRZ (Machine Readable Zone) parsing and BAC (Basic Access Control) key generation
 * for ePassport/eID chip authentication
 * 
 * MIGRATION: Using react-native-quick-crypto instead of expo-crypto
 * for better performance and reliability
 */

import { Buffer } from '@craftzdog/react-native-buffer';
import QuickCrypto from 'react-native-quick-crypto';
import { adjustParity } from './crypto';

export type MrzData = {
  // BAC key data (required for authentication)
  documentNumber: string;
  dateOfBirth: string; // YYMMDD
  expiryDate: string; // YYMMDD
  
  // Additional extracted information
  documentType?: string; // I, P, A, etc.
  countryCode?: string; // 3-letter country code
  nationality?: string; // 3-letter nationality code
  sex?: string; // M, F, X, or <
  surname?: string;
  givenNames?: string;
  optionalData?: string;
};

export type BacKeys = {
  kEnc: Uint8Array; // 16 bytes
  kMac: Uint8Array; // 16 bytes
};

/**
 * Parses MRZ code to extract document number, date of birth, and expiry date
 * Supports TD1 format (ID cards) and TD3 format (passports) per ICAO 9303
 * 
 * TD1 format (ID card - 3 lines of 30 chars):
 * Line 1: Document type (1) + Country (3) + Document number (9) + Check digit + Optional + DOB (6) + Check + Optional
 * Line 2: DOB (6) + Check + Sex (1) + Expiry (6) + Check + Nationality (3) + Optional + Check
 * Line 3: Name fields
 * 
 * TD3 format (Passport - 2 lines of 44 chars):
 * Line 1: Document type + Country + Name
 * Line 2: Document number (9) + Check + Nationality (3) + DOB (6) + Check + Sex (1) + Expiry (6) + Check + Optional
 */
export function parseMrz(mrzCode: string): MrzData | null {
  try {
    // Remove whitespace and split into lines
    const lines = mrzCode
      .trim()
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    if (lines.length < 2) {
      console.warn('MRZ: Not enough lines', lines.length);
      return null;
    }

    // Determine format: TD1 (3 lines, ~30 chars) or TD3 (2 lines, ~44 chars)
    const isTd1 = lines.length >= 3 && lines[0].length <= 36;
    const isTd3 = lines.length >= 2 && lines[1].length >= 36;

    let documentNumber = '';
    let dateOfBirth = '';
    let expiryDate = '';
    let documentType = '';
    let countryCode = '';
    let nationality = '';
    let sex = '';
    let surname = '';
    let givenNames = '';
    let optionalData = '';

    if (isTd1) {
      // TD1 Format (ID Card) - 3 lines of 30 characters per ICAO 9303
      // Line 1: I<ECU0387141860<<<<<1005025570
      //         ^ ^^^ ^^^^^^^^^ ^
      //         | |   |         Check digit
      //         | |   Document number (9 chars: positions 5-13)
      //         | Country code (3 chars: positions 2-4 = ECU)
      //         Document type (1 char: position 0 = I)
      //         Position 1 is filler '<'
      // Line 2: 0107046M3210053ECU<SI<<<<<<<<9
      //         ^^^^^^ ^ ^^^^^^ ^^^
      //         DOB    | Expiry Nationality
      //         (6)    Sex (1 char)
      // Line 3: PADILLA<LAGUNA<<ALEX<ROLANDO<<
      //         ^^^^^^^^^^^^^^^^ ^^^^^^^^^^^^^^
      //         Surname          Given names
      
      const line1 = lines[0].replace(/\s/g, '');
      const line2 = lines[1].replace(/\s/g, '');
      const line3 = lines[2]?.replace(/\s/g, '') || '';

      // TD1 Line 1 structure (30 chars):
      // Pos 0: Document type (1 char: I, P, A, C, etc.)
      // Pos 1: Filler (usually '<')
      // Pos 2-4: Country code (3 chars: ISO 3166-1 alpha-3)
      // Pos 5-13: Document number (9 chars)
      // Pos 14: Check digit for document number
      // Pos 15-29: Optional data

      // Extract document type (position 0)
      if (line1.length >= 1) {
        documentType = line1[0];
      }

      // Extract country code (positions 2-4, skip position 1 which is filler)
      if (line1.length >= 5) {
        countryCode = line1.substring(2, 5).replace(/</g, '');
      }

      // Extract document number (positions 5-13, exactly 9 chars for BAC)
      if (line1.length >= 14) {
        const docNum = line1.substring(5, 14);
        // Document number should be 9 chars, pad with '<' if shorter
        // Remove any non-digit characters (like '<' padding) and ensure it's exactly 9 chars
        let cleanDocNum = docNum.replace(/[^0-9]/g, '');
        if (cleanDocNum.length > 9) {
          cleanDocNum = cleanDocNum.substring(0, 9);
        }
        // Pad with '<' to exactly 9 chars for BAC
        documentNumber = cleanDocNum.padEnd(9, '<').substring(0, 9);
        
        // Debug: log if we detect any issues
        if (docNum !== cleanDocNum && docNum.length === 9) {
          console.warn('MRZ: Document number had non-digit characters, cleaned:', {
            original: docNum,
            cleaned: documentNumber,
          });
        }
      }

      // Extract dates and other data from line 2
      // TD1 Line 2 format: DOB(6) + Check(1) + Sex(1) + Expiry(6) + Check(1) + Nationality(3) + Optional + Check
      // Example: 0107046M3210053ECU<SI<<<<<<<<9
      
      // DOB: first 6 digits
      const dobMatch = line2.match(/^(\d{6})/);
      if (dobMatch) {
        dateOfBirth = dobMatch[1];
      }

      // Sex: after DOB(6) + Check(1) = position 7
      if (line2.length >= 8) {
        sex = line2[7];
      }

      // Expiry: after DOB(6) + Check(1) + Sex(1) = starting at position 8
      if (line2.length >= 14) {
        const expiryMatch = line2.substring(8, 14).match(/^(\d{6})/);
        if (expiryMatch) {
          expiryDate = expiryMatch[1];
        }
      }

      // Nationality: after Expiry(6) + Check(1) = starting at position 15
      if (line2.length >= 18) {
        nationality = line2.substring(15, 18).replace(/</g, '');
      }

      // Optional data: after Nationality(3), before final check digit
      if (line2.length >= 19) {
        const optionalStart = 18;
        const optionalEnd = line2.length - 1; // Exclude final check digit
        if (optionalEnd > optionalStart) {
          optionalData = line2.substring(optionalStart, optionalEnd).replace(/</g, ' ').trim();
        }
      }

      // Fallback: find all 6-digit date patterns in line 2
      if (!dateOfBirth || !expiryDate) {
        const allDates = line2.match(/\d{6}/g);
        if (allDates && allDates.length >= 2) {
          // First date is DOB, second is expiry
          dateOfBirth = allDates[0];
          expiryDate = allDates[1];
        }
      }

      // Extract name from line 3
      // Format: SURNAME<SECOND_SURNAME<<GIVEN_NAME<SECOND_GIVEN_NAME<<
      if (line3.length > 0) {
        // Split by '<<' to separate surname and given names
        const nameParts = line3.split('<<');
        if (nameParts.length >= 1) {
          // Surname part (may contain '<' separator for multiple surnames)
          surname = nameParts[0].replace(/</g, ' ').trim();
        }
        if (nameParts.length >= 2) {
          // Given names part (may contain '<' separator for multiple given names)
          givenNames = nameParts[1].replace(/</g, ' ').trim();
        }
      }

    } else if (isTd3) {
      // TD3 Format (Passport)
      // Line 2: Document number (9) + Check + Nationality (3) + DOB (6) + Check + Sex (1) + Expiry (6) + Check
      const line2 = lines[1].replace(/\s/g, '');

      // Document number: first 9 chars
      if (line2.length >= 9) {
        documentNumber = line2.substring(0, 9);
      }

      // DOB: after nationality (3 chars) = position 13-18
      if (line2.length >= 19) {
        dateOfBirth = line2.substring(13, 19);
      }

      // Expiry: after sex (1 char) = position 20-25
      if (line2.length >= 26) {
        expiryDate = line2.substring(20, 26);
      }
    } else {
      // Try generic parsing for other formats
      const line1 = lines[0].replace(/\s/g, '');
      const line2 = lines[1].replace(/\s/g, '');

      // Try to find document number in first line (after country code)
      if (line1.length >= 5) {
        const afterCountry = line1.substring(4);
        const docNumMatch = afterCountry.match(/^([A-Z0-9]{1,9})<?/);
        if (docNumMatch) {
          documentNumber = docNumMatch[1].padEnd(9, '<').substring(0, 9);
        }
      }

      // Try to find dates in second line
      const allDates = line2.match(/\d{6}/g);
      if (allDates && allDates.length >= 2) {
        dateOfBirth = allDates[0];
        expiryDate = allDates[1];
      }
    }

    // Validate extracted data (BAC key data is required)
    if (!documentNumber || !dateOfBirth || !expiryDate) {
      console.warn('MRZ parsing failed:', {
        documentNumber: documentNumber || 'missing',
        dateOfBirth: dateOfBirth || 'missing',
        expiryDate: expiryDate || 'missing',
        lines: lines.length,
        line1Length: lines[0]?.length,
        line2Length: lines[1]?.length,
      });
      return null;
    }

    // Ensure document number is exactly 9 chars (padded with '<')
    // Remove any letters or invalid characters, keep only digits and '<' padding
    let cleanDocNum = documentNumber.replace(/[^0-9<]/g, '');
    // Extract digits first, then pad
    const digits = cleanDocNum.replace(/</g, '');
    if (digits.length > 9) {
      cleanDocNum = digits.substring(0, 9);
    } else {
      cleanDocNum = digits;
    }
    documentNumber = cleanDocNum.padEnd(9, '<').substring(0, 9);

    // Validate dates are 6 digits
    if (!/^\d{6}$/.test(dateOfBirth) || !/^\d{6}$/.test(expiryDate)) {
      console.warn('MRZ: Invalid date format', { dateOfBirth, expiryDate });
      return null;
    }

    return {
      // Required for BAC
      documentNumber,
      dateOfBirth,
      expiryDate,
      // Additional information
      documentType: documentType || undefined,
      countryCode: countryCode || undefined,
      nationality: nationality || undefined,
      sex: sex || undefined,
      surname: surname || undefined,
      givenNames: givenNames || undefined,
      optionalData: optionalData || undefined,
    };
  } catch (error) {
    console.warn('MRZ parsing error', error);
    return null;
  }
}

/**
 * Generates BAC keys from MRZ data using SHA-1 hashing
 * Per ICAO 9303, BAC key derivation:
 * - Compute KSeed = SHA-1(MRZ_information) truncated to 16 bytes
 * - MRZ_information = DocumentNumber + CheckDigit + DOB + CheckDigit + Expiry + CheckDigit
 * - Derive K_ENC and K_MAC using KDF with constants C0 and C1
 * - Apply 3DES parity adjustment to both keys
 * 
 * @param mrzData - Parsed MRZ data containing document number, DOB, and expiry date
 * @returns BAC keys (K_ENC and K_MAC) or null if generation fails
 */
export function generateBacKeys(mrzData: MrzData): BacKeys | null {
  try {
    // Prepare input strings for hashing
    // Document number: padded to 9 chars with '<'
    const docNumber = mrzData.documentNumber.padEnd(9, '<').substring(0, 9);
    const dob = mrzData.dateOfBirth; // YYMMDD
    const expiry = mrzData.expiryDate; // YYMMDD

    // Calculate check digits per ICAO 9303 specification
    const docCheckDigit = calculateCheckDigit(docNumber);
    const dobCheckDigit = calculateCheckDigit(dob);
    const expiryCheckDigit = calculateCheckDigit(expiry);

    // Create MRZ_information string for key derivation (CRITICAL: includes check digits)
    // Format: DocumentNumber(9) + Check(1) + DOB(6) + Check(1) + Expiry(6) + Check(1) = 24 characters
    // This is the EXACT format required by ICAO 9303 Section 2.1
    const mrzInformation = docNumber + docCheckDigit + dob + dobCheckDigit + expiry + expiryCheckDigit;

    // Validate MRZ_information format
    if (mrzInformation.length !== 24) {
      console.warn('BAC: Invalid MRZ_information length', { mrzInformation, length: mrzInformation.length });
      return null;
    }

    // Log the MRZ_information being used for debugging
    console.log('=== BAC Key Generation (ICAO 9303) ===');
    console.log('MRZ_information:', mrzInformation);
    console.log('  Document Number:', docNumber, '+ Check Digit:', docCheckDigit);
    console.log('  Date of Birth:', dob, '+ Check Digit:', dobCheckDigit);
    console.log('  Expiry Date:', expiry, '+ Check Digit:', expiryCheckDigit);

    // Step 2.2: Compute KSeed = SHA-1(MRZ_information) truncated to 16 bytes
    const hash = QuickCrypto.createHash('sha1').update(mrzInformation, 'utf8').digest();
    const hashBytes = new Uint8Array(hash);

    // SHA-1 produces 20 bytes (160 bits)
    if (hashBytes.length !== 20) {
      console.warn('BAC: Invalid SHA-1 hash length', { length: hashBytes.length });
      return null;
    }

    // Extract KSeed: first 16 bytes (most significant 16 bytes of SHA-1 hash)
    const kSeed = hashBytes.slice(0, 16);
    console.log('KSeed (16 bytes):', bytesToHex(kSeed));

    // Step 2.3: Derive K_ENC and K_MAC using KDF
    // Constants per ICAO 9303:
    // C0 = 0x00000001 for K_ENC
    // C1 = 0x00000002 for K_MAC
    const C0 = new Uint8Array([0x00, 0x00, 0x00, 0x01]);
    const C1 = new Uint8Array([0x00, 0x00, 0x00, 0x02]);

    // K_ENC_raw = SHA-1(KSeed || C0) truncated to 16 bytes
    const kEncInput = new Uint8Array(20);
    kEncInput.set(kSeed, 0);
    kEncInput.set(C0, 16);
    const kEncHash = QuickCrypto.createHash('sha1').update(Buffer.from(kEncInput) as any).digest();
    const kEncRaw = new Uint8Array(kEncHash.slice(0, 16));

    // K_MAC_raw = SHA-1(KSeed || C1) truncated to 16 bytes
    const kMacInput = new Uint8Array(20);
    kMacInput.set(kSeed, 0);
    kMacInput.set(C1, 16);
    const kMacHash = QuickCrypto.createHash('sha1').update(Buffer.from(kMacInput) as any).digest();
    const kMacRaw = new Uint8Array(kMacHash.slice(0, 16));

    console.log('K_ENC_raw (before parity):', bytesToHex(kEncRaw));
    console.log('K_MAC_raw (before parity):', bytesToHex(kMacRaw));

    // Step 2.4: CRITICAL - Adjust 3DES parity for both keys
    const kEnc = adjustParity(kEncRaw);
    const kMac = adjustParity(kMacRaw);

    console.log('K_ENC (after parity):', bytesToHex(kEnc));
    console.log('K_MAC (after parity):', bytesToHex(kMac));
    console.log('=== BAC Keys Generated Successfully ===');

    return {
      kEnc,
      kMac,
    };
  } catch (error) {
    console.warn('BAC key generation error', error);
    return null;
  }
}

/**
 * Converts hex string to byte array
 * TODO: Will be used for BAC key operations
 */
export function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substr(i, 2), 16);
  }
  return bytes;
}

/**
 * Converts byte array to hex string
 * TODO: Will be used for BAC key operations
 */
export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Calculate MRZ check digit per ICAO 9303
 * Used to compute check digits for document number, date of birth, and expiry date
 * 
 * Algorithm:
 * - Each character is assigned a value (0-9 = face value, A-Z = 10-35, < = 0)
 * - Multiply each value by weight (7, 3, 1, 7, 3, 1, ...)
 * - Sum all products
 * - Check digit = sum % 10
 * 
 * @param input - String to calculate check digit for
 * @returns Check digit (0-9)
 */
export function calculateCheckDigit(input: string): number {
  const weights = [7, 3, 1];
  let sum = 0;

  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    let value: number;

    if (char >= '0' && char <= '9') {
      // Digits have face value
      value = parseInt(char, 10);
    } else if (char >= 'A' && char <= 'Z') {
      // A=10, B=11, ..., Z=35
      value = char.charCodeAt(0) - 'A'.charCodeAt(0) + 10;
    } else {
      // '<' and other fillers = 0
      value = 0;
    }

    const weight = weights[i % 3];
    sum += value * weight;
  }

  return sum % 10;
}

