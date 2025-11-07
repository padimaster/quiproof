/**
 * BAC (Basic Access Control) Mutual Authentication Protocol
 * Per ICAO 9303, Part 11 - Security Mechanisms for MRTDs
 * 
 * This module implements the BAC mutual authentication protocol
 * for secure communication with ePassport/eID chips
 */

import {
    bytesToHex,
    bytesToNumberArray,
    calculateCBCMAC,
    decrypt3DESCBC,
    deriveSessionKeys,
    encrypt3DESCBC,
    generateRandomBytes,
    numberArrayToBytes
} from './crypto';
import type { BacKeys } from './mrz';

/**
 * Generates random bytes for challenges and ephemeral keys
 */
function generateRandomData(length: number): Uint8Array {
  return generateRandomBytes(length);
}

/**
 * GET CHALLENGE command
 * Retrieves a random 8-byte challenge from the chip (RND.ICC)
 * 
 * APDU: 00 84 00 00 08
 * - CLA: 0x00
 * - INS: 0x84 (GET CHALLENGE)
 * - P1: 0x00
 * - P2: 0x00
 * - Le: 0x08 (expect 8 bytes)
 * 
 * Response: RND.ICC (8 bytes) + SW1 SW2
 */
export function getChallengeCommand(): number[] {
  return [
    0x00, // CLA
    0x84, // INS: GET CHALLENGE
    0x00, // P1
    0x00, // P2
    0x08, // Le: expect 8 bytes
  ];
}

/**
 * MUTUAL AUTHENTICATE command
 * Sends encrypted and MAC'd challenges to the chip
 * 
 * APDU: 00 82 00 00 28 [40 bytes of encrypted data] 28
 * - CLA: 0x00
 * - INS: 0x82 (MUTUAL AUTHENTICATE)
 * - P1: 0x00
 * - P2: 0x00
 * - Lc: 0x28 (40 bytes of data)
 * - Data: Encrypted and MAC'd challenges (40 bytes)
 * - Le: 0x28 (expect 40 bytes response)
 * 
 * Response: Encrypted response (40 bytes) + SW1 SW2
 */
export function mutualAuthenticateCommand(encryptedData: Uint8Array): number[] {
  if (encryptedData.length !== 40) {
    throw new Error('MUTUAL AUTHENTICATE requires exactly 40 bytes of encrypted data');
  }
  
  return [
    0x00, // CLA
    0x82, // INS: MUTUAL AUTHENTICATE
    0x00, // P1
    0x00, // P2
    0x28, // Lc: 40 bytes of data
    ...bytesToNumberArray(encryptedData), // Encrypted data (40 bytes)
    0x28, // Le: expect 40 bytes response
  ];
}

/**
 * BAC Mutual Authentication Protocol (ICAO 9303 compliant)
 * 
 * This implements the 3-pass authentication protocol defined in ICAO 9303 Section 3.
 * 
 * Protocol Flow:
 * 1. GET CHALLENGE - Request RND.IC (8 bytes) from chip
 * 2. Generate RND.IFD (8 bytes) and K_IFD (16 bytes) - ephemeral key material
 * 3. Construct plaintext S = RND.IFD || RND.IC || K_IFD (32 bytes)
 * 4. Encrypt S with master key K_ENC using 3DES-CBC (IV=zeros) → E_IFD (32 bytes)
 * 5. Calculate Retail MAC over E_IFD using K_MAC → M_IFD (8 bytes)
 * 6. Send MUTUAL AUTHENTICATE with E_IFD || M_IFD (40 bytes)
 * 7. Receive chip response: E_IC || M_IC (40 bytes)
 * 8. Verify M_IC using K_MAC
 * 9. Decrypt E_IC to get RND.IC || RND.IFD || K_ICC
 * 10. Verify RND.IC and RND.IFD match expected values
 * 11. Derive session keys KS_ENC and KS_MAC from K_IFD ⊕ K_ICC
 * 
 * @param bacKeys - Master BAC keys (K_ENC and K_MAC) derived from MRZ
 * @param sendCommand - Function to send APDU commands to the chip
 * @returns Session keys (KS_ENC, KS_MAC) if authentication succeeds, null otherwise
 */
export interface BacAuthResult {
  ksEnc: Uint8Array;
  ksMac: Uint8Array;
  rndIC: Uint8Array;
  rndIFD: Uint8Array;
}

export async function performBacMutualAuthentication(
  bacKeys: BacKeys,
  sendCommand: (command: number[]) => Promise<number[]>
): Promise<BacAuthResult | null> {
  try {
    console.log('========================================');
    console.log('BAC MUTUAL AUTHENTICATION PROTOCOL');
    console.log('ICAO 9303 - 3-Pass Authentication');
    console.log('========================================');
    
    // ============================================================
    // STEP 1: GET CHALLENGE - Request RND.IC from chip
    // ============================================================
    console.log('\n🔐 STEP 1: GET CHALLENGE');
    console.log('Requesting 8-byte random challenge from chip...');
    
    const getChallengeCmd = getChallengeCommand();
    const challengeResponse = await sendCommand(getChallengeCmd);
    
    if (!challengeResponse || challengeResponse.length < 10) {
      throw new Error('Invalid GET CHALLENGE response');
    }
    
    // Check status words
    const challengeSw1 = challengeResponse[challengeResponse.length - 2];
    const challengeSw2 = challengeResponse[challengeResponse.length - 1];
    
    if (challengeSw1 !== 0x90 || challengeSw2 !== 0x00) {
      throw new Error(`GET CHALLENGE failed: ${challengeSw1.toString(16)} ${challengeSw2.toString(16)}`);
    }
    
    // Extract RND.IC (8 bytes before status words)
    const rndIc = numberArrayToBytes(challengeResponse.slice(0, 8));
    console.log('✅ RND.IC received:', bytesToHex(rndIc));
    
    // ============================================================
    // STEP 2: Generate IFD challenge and ephemeral key material
    // ============================================================
    console.log('\n🔐 STEP 2: GENERATE IFD CHALLENGE AND EPHEMERAL KEY');
    console.log('Generating RND.IFD (8 bytes) and K_IFD (16 bytes)...');
    
    // Generate our random challenge (8 bytes)
    const rndIfd = generateRandomData(8);
    console.log('✅ RND.IFD generated:', bytesToHex(rndIfd));
    
    // Generate ephemeral key material (16 bytes) - CRITICAL: Must be 16 bytes!
    const kIfd = generateRandomData(16);
    console.log('✅ K_IFD generated (16 bytes):', bytesToHex(kIfd));
    
    // ============================================================
    // STEP 3: Construct plaintext S for encryption
    // ============================================================
    console.log('\n🔐 STEP 3: CONSTRUCT PLAINTEXT');
    console.log('Format: S = RND.IFD (8) || RND.IC (8) || K_IFD (16) = 32 bytes');
    
    const plaintext = new Uint8Array(32);
    plaintext.set(rndIfd, 0);      // RND.IFD at bytes 0-7
    plaintext.set(rndIc, 8);       // RND.IC at bytes 8-15
    plaintext.set(kIfd, 16);       // K_IFD at bytes 16-31
    
    console.log('Plaintext S (32 bytes):', bytesToHex(plaintext));
    console.log('  RND.IFD [0-7]  :', bytesToHex(rndIfd));
    console.log('  RND.IC  [8-15] :', bytesToHex(rndIc));
    console.log('  K_IFD   [16-31]:', bytesToHex(kIfd));
    
    // ============================================================
    // STEP 4: Encrypt plaintext S with master key K_ENC
    // ============================================================
    console.log('\n🔐 STEP 4: ENCRYPT WITH 3DES-CBC');
    console.log('Key: K_ENC (master encryption key from MRZ)');
    console.log('IV: Zero vector (8 bytes of 0x00)');
    console.log('Mode: 3DES-CBC, NoPadding');
    
    const kEnc = bacKeys.kEnc;
    const kMac = bacKeys.kMac;
    console.log('K_ENC:', bytesToHex(kEnc));
    console.log('K_MAC:', bytesToHex(kMac));
    
    const zeroIV = new Uint8Array(8); // IV = 0x0000000000000000
    const eIfd = encrypt3DESCBC(kEnc, zeroIV, plaintext);
    console.log('✅ E_IFD (encrypted, 32 bytes):', bytesToHex(eIfd));
    
    // ============================================================
    // STEP 5: Calculate Retail MAC over encrypted data
    // ============================================================
    console.log('\n🔐 STEP 5: CALCULATE RETAIL MAC');
    console.log('Algorithm: ISO 9797-1 Algorithm 3 (Retail MAC)');
    console.log('Key: K_MAC (master MAC key from MRZ)');
    console.log('Input: E_IFD (32 bytes of encrypted data)');
    
    const mIfd = calculateCBCMAC(kMac, eIfd);
    console.log('✅ M_IFD (MAC, 8 bytes):', bytesToHex(mIfd));
    
    // ============================================================
    // STEP 6: Send MUTUAL AUTHENTICATE command
    // ============================================================
    console.log('\n🔐 STEP 6: SEND MUTUAL AUTHENTICATE');
    console.log('Command data: E_IFD (32) || M_IFD (8) = 40 bytes');
    
    const mutualAuthData = new Uint8Array(40);
    mutualAuthData.set(eIfd, 0);   // E_IFD (32 bytes)
    mutualAuthData.set(mIfd, 32);  // M_IFD (8 bytes)
    
    console.log('Command data (40 bytes):', bytesToHex(mutualAuthData));
    
    const mutualAuthCmd = mutualAuthenticateCommand(mutualAuthData);
    console.log('Sending MUTUAL AUTHENTICATE APDU...');
    
    const mutualAuthResponse = await sendCommand(mutualAuthCmd);
    
    if (!mutualAuthResponse) {
      throw new Error('No response from MUTUAL AUTHENTICATE command');
    }
    
    console.log('Response length:', mutualAuthResponse.length, 'bytes');
    console.log('Response (hex):', bytesToHex(numberArrayToBytes(mutualAuthResponse)));
    
    // Check if we have at least status words (2 bytes)
    if (mutualAuthResponse.length < 2) {
      throw new Error(`Invalid MUTUAL AUTHENTICATE response: too short (${mutualAuthResponse.length} bytes)`);
    }
    
    // ============================================================
    // STEP 7: Check response status
    // ============================================================
    console.log('\n🔐 STEP 7: CHECK RESPONSE STATUS');
    
    const mutualAuthSw1 = mutualAuthResponse[mutualAuthResponse.length - 2];
    const mutualAuthSw2 = mutualAuthResponse[mutualAuthResponse.length - 1];
    const statusCode = `${mutualAuthSw1.toString(16).padStart(2, '0')} ${mutualAuthSw2.toString(16).padStart(2, '0')}`;
    
    console.log('Status words:', statusCode);
    
    // If status is not success (0x90 0x00), report detailed error
    if (mutualAuthSw1 !== 0x90 || mutualAuthSw2 !== 0x00) {
      let errorMessage = `MUTUAL AUTHENTICATE failed: Status ${statusCode}`;
      
      // Common BAC error codes per ICAO 9303
      if (mutualAuthSw1 === 0x69 && mutualAuthSw2 === 0x82) {
        errorMessage += ' (Security status not satisfied - CRITICAL: Wrong keys or MAC. Check MRZ_information and parity adjustment!)';
      } else if (mutualAuthSw1 === 0x63 && mutualAuthSw2 === 0x00) {
        errorMessage += ' (Authentication failed - Verification error)';
      } else if (mutualAuthSw1 === 0x6a && mutualAuthSw2 === 0x80) {
        errorMessage += ' (Incorrect parameters in command data)';
      } else if (mutualAuthSw1 === 0x6a && mutualAuthSw2 === 0x86) {
        errorMessage += ' (Incorrect P1/P2 parameters)';
      } else if (mutualAuthSw1 === 0x67 && mutualAuthSw2 === 0x00) {
        errorMessage += ' (Wrong length - Expected 40 bytes)';
      } else if (mutualAuthSw1 === 0x69 && mutualAuthSw2 === 0x85) {
        errorMessage += ' (Conditions not satisfied)';
      }
      
      throw new Error(errorMessage);
    }
    
    console.log('✅ Status OK (90 00)');
    
    // Check if we have the expected 40 bytes of data + 2 status bytes
    if (mutualAuthResponse.length < 42) {
      throw new Error(`Invalid MUTUAL AUTHENTICATE response: expected 42 bytes (40 data + 2 status), got ${mutualAuthResponse.length} bytes`);
    }
    
    // ============================================================
    // STEP 8: Extract and verify chip's response
    // ============================================================
    console.log('\n🔐 STEP 8: VERIFY CHIP RESPONSE');
    console.log('Response format: E_IC (32) || M_IC (8) = 40 bytes');
    
    const encryptedResponse = numberArrayToBytes(mutualAuthResponse.slice(0, 40));
    const eIc = encryptedResponse.slice(0, 32);  // Encrypted data from chip
    const mIc = encryptedResponse.slice(32, 40); // MAC from chip
    
    console.log('E_IC (encrypted, 32 bytes):', bytesToHex(eIc));
    console.log('M_IC (MAC, 8 bytes):', bytesToHex(mIc));
    
    // Verify MAC using K_MAC
    console.log('Verifying M_IC using K_MAC...');
    const calculatedMIc = calculateCBCMAC(kMac, eIc);
    const macMatch = calculatedMIc.every((byte, i) => byte === mIc[i]);
    
    if (!macMatch) {
      console.error('MAC verification FAILED!');
      console.error('Expected:', bytesToHex(mIc));
      console.error('Calculated:', bytesToHex(calculatedMIc));
      throw new Error('MAC verification failed - chip response may be tampered or keys are incorrect');
    }
    
    console.log('✅ MAC verification successful');
    
    // ============================================================
    // STEP 9: Decrypt chip response and extract K_ICC
    // ============================================================
    console.log('\n🔐 STEP 9: DECRYPT CHIP RESPONSE');
    console.log('Decrypting E_IC with K_ENC...');
    
    const decryptedResponse = decrypt3DESCBC(kEnc, zeroIV, eIc);
    console.log('Decrypted response (32 bytes):', bytesToHex(decryptedResponse));
    
    // Extract components from decrypted response
    // Format: RND.IC (8) || RND.IFD (8) || K_ICC (16) = 32 bytes
    const responseRndIc = decryptedResponse.slice(0, 8);
    const responseRndIfd = decryptedResponse.slice(8, 16);
    const kIcc = decryptedResponse.slice(16, 32);  // Ephemeral key from chip (16 bytes)
    
    console.log('Decrypted structure:');
    console.log('  RND.IC  [0-7]  :', bytesToHex(responseRndIc));
    console.log('  RND.IFD [8-15] :', bytesToHex(responseRndIfd));
    console.log('  K_ICC   [16-31]:', bytesToHex(kIcc));
    
    // ============================================================
    // STEP 10: Verify challenges match
    // ============================================================
    console.log('\n🔐 STEP 10: VERIFY CHALLENGES');
    
    // Verify RND.IC matches what we received in Step 1
    const rndIcMatch = responseRndIc.every((byte, i) => byte === rndIc[i]);
    if (!rndIcMatch) {
      console.error('RND.IC mismatch!');
      console.error('Expected:', bytesToHex(rndIc));
      console.error('Received:', bytesToHex(responseRndIc));
      throw new Error('RND.IC mismatch in chip response - authentication failed');
    }
    console.log('✅ RND.IC matches');
    
    // Verify RND.IFD matches what we sent
    const rndIfdMatch = responseRndIfd.every((byte, i) => byte === rndIfd[i]);
    if (!rndIfdMatch) {
      console.error('RND.IFD mismatch!');
      console.error('Expected:', bytesToHex(rndIfd));
      console.error('Received:', bytesToHex(responseRndIfd));
      throw new Error('RND.IFD mismatch in chip response - authentication failed');
    }
    console.log('✅ RND.IFD matches');
    
    // ============================================================
    // STEP 11: Derive session keys from ephemeral keys
    // ============================================================
    console.log('\n🔐 STEP 11: DERIVE SESSION KEYS');
    console.log('Deriving KS_ENC and KS_MAC from K_IFD ⊕ K_ICC...');
    
    const sessionKeys = deriveSessionKeys(kIfd, kIcc);
    
    console.log('\n========================================');
    console.log('✅ BAC MUTUAL AUTHENTICATION SUCCESS!');
    console.log('========================================');
    console.log('Secure channel established.');
    console.log('Session keys ready for encrypted communication.');
    console.log('Next step: Read data groups (DG1, DG2, etc.) using secure messaging.');
    console.log('========================================\n');
    
    // Return session keys and random values for secure channel communication
    return {
      ksEnc: sessionKeys.ksEnc,
      ksMac: sessionKeys.ksMac,
      rndIC: rndIc,
      rndIFD: rndIfd
    };
    
  } catch (error) {
    console.error('\n========================================');
    console.error('❌ BAC MUTUAL AUTHENTICATION FAILED');
    console.error('========================================');
    console.error('Error:', error);
    console.error('========================================\n');
    return null;
  }
}

