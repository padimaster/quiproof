/**
 * BAC (Basic Access Control) Mutual Authentication Protocol
 * Per ICAO 9303, Part 11 - Security Mechanisms for MRTDs
 * 
 * This module implements the BAC mutual authentication protocol
 * for secure communication with ePassport/eID chips
 */

import {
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
    // ============================================================
    // STEP 1: GET CHALLENGE - Request RND.IC from chip
    // ============================================================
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
    
    // ============================================================
    // STEP 2: Generate IFD challenge and ephemeral key material
    // ============================================================
    // Generate our random challenge (8 bytes)
    const rndIfd = generateRandomData(8);
    
    // Generate ephemeral key material (16 bytes)
    const kIfd = generateRandomData(16);
    
    // ============================================================
    // STEP 3: Construct plaintext S for encryption
    // ============================================================
    const plaintext = new Uint8Array(32);
    plaintext.set(rndIfd, 0);      // RND.IFD at bytes 0-7
    plaintext.set(rndIc, 8);       // RND.IC at bytes 8-15
    plaintext.set(kIfd, 16);       // K_IFD at bytes 16-31
    
    // ============================================================
    // STEP 4: Encrypt plaintext S with master key K_ENC
    // ============================================================
    const kEnc = bacKeys.kEnc;
    const kMac = bacKeys.kMac;
    
    const zeroIV = new Uint8Array(8); // IV = 0x0000000000000000
    const eIfd = encrypt3DESCBC(kEnc, zeroIV, plaintext);
    
    // ============================================================
    // STEP 5: Calculate Retail MAC over encrypted data
    // ============================================================
    const mIfd = calculateCBCMAC(kMac, eIfd);
    
    // ============================================================
    // STEP 6: Send MUTUAL AUTHENTICATE command
    // ============================================================
    
    const mutualAuthData = new Uint8Array(40);
    mutualAuthData.set(eIfd, 0);   // E_IFD (32 bytes)
    mutualAuthData.set(mIfd, 32);  // M_IFD (8 bytes)
    
    const mutualAuthCmd = mutualAuthenticateCommand(mutualAuthData);
    const mutualAuthResponse = await sendCommand(mutualAuthCmd);
    
    if (!mutualAuthResponse) {
      throw new Error('No response from MUTUAL AUTHENTICATE command');
    }
    
    // Check if we have at least status words (2 bytes)
    if (mutualAuthResponse.length < 2) {
      throw new Error(`Invalid MUTUAL AUTHENTICATE response: too short (${mutualAuthResponse.length} bytes)`);
    }
    
    // ============================================================
    // STEP 7: Check response status
    // ============================================================
    const mutualAuthSw1 = mutualAuthResponse[mutualAuthResponse.length - 2];
    const mutualAuthSw2 = mutualAuthResponse[mutualAuthResponse.length - 1];
    
    // If status is not success (0x90 0x00), report error
    if (mutualAuthSw1 !== 0x90 || mutualAuthSw2 !== 0x00) {
      throw new Error(`MUTUAL AUTHENTICATE failed: ${mutualAuthSw1.toString(16)} ${mutualAuthSw2.toString(16)}`);
    }
    
    // Check if we have the expected 40 bytes of data + 2 status bytes
    if (mutualAuthResponse.length < 42) {
      throw new Error(`Invalid MUTUAL AUTHENTICATE response: expected 42 bytes, got ${mutualAuthResponse.length} bytes`);
    }
    
    // ============================================================
    // STEP 8: Extract and verify chip's response
    // ============================================================
    const encryptedResponse = numberArrayToBytes(mutualAuthResponse.slice(0, 40));
    const eIc = encryptedResponse.slice(0, 32);  // Encrypted data from chip
    const mIc = encryptedResponse.slice(32, 40); // MAC from chip
    
    // Verify MAC using K_MAC
    const calculatedMIc = calculateCBCMAC(kMac, eIc);
    const macMatch = calculatedMIc.every((byte, i) => byte === mIc[i]);
    
    if (!macMatch) {
      throw new Error('MAC verification failed');
    }
    
    // ============================================================
    // STEP 9: Decrypt chip response and extract K_ICC
    // ============================================================
    const decryptedResponse = decrypt3DESCBC(kEnc, zeroIV, eIc);
    
    // Extract components from decrypted response
    // Format: RND.IC (8) || RND.IFD (8) || K_ICC (16) = 32 bytes
    const responseRndIc = decryptedResponse.slice(0, 8);
    const responseRndIfd = decryptedResponse.slice(8, 16);
    const kIcc = decryptedResponse.slice(16, 32);  // Ephemeral key from chip (16 bytes)
    
    // ============================================================
    // STEP 10: Verify challenges match
    // ============================================================
    // Verify RND.IC matches what we received in Step 1
    const rndIcMatch = responseRndIc.every((byte, i) => byte === rndIc[i]);
    if (!rndIcMatch) {
      throw new Error('RND.IC mismatch in chip response');
    }
    
    // Verify RND.IFD matches what we sent
    const rndIfdMatch = responseRndIfd.every((byte, i) => byte === rndIfd[i]);
    if (!rndIfdMatch) {
      throw new Error('RND.IFD mismatch in chip response');
    }
    
    // ============================================================
    // STEP 11: Derive session keys from ephemeral keys
    // ============================================================
    const sessionKeys = deriveSessionKeys(kIfd, kIcc);
    
    // Return session keys and random values for secure channel communication
    return {
      ksEnc: sessionKeys.ksEnc,
      ksMac: sessionKeys.ksMac,
      rndIC: rndIc,
      rndIFD: rndIfd
    };
    
  } catch {
    return null;
  }
}

