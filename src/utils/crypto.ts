/**
 * Cryptographic operations for ePassport/eID BAC protocol
 * Using react-native-quick-crypto for native performance and correctness
 * 
 * MIGRATION: Moved from crypto-js to react-native-quick-crypto
 * - crypto-js is discontinued and has issues with proper crypto implementations
 * - react-native-quick-crypto uses native OpenSSL (58x faster)
 * - Provides Node.js-compatible crypto APIs
 */

// React Native Quick Crypto provides Node.js-compatible crypto APIs
import { Buffer } from '@craftzdog/react-native-buffer';
import QuickCrypto from 'react-native-quick-crypto';

/**
 * Converts byte array to hex string
 */
export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Converts hex string to byte array
 */
export function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substr(i, 2), 16);
  }
  return bytes;
}

/**
 * Converts byte array to number array (for APDU commands)
 */
export function bytesToNumberArray(bytes: Uint8Array): number[] {
  return Array.from(bytes);
}

/**
 * Converts number array to Uint8Array
 */
export function numberArrayToBytes(arr: number[]): Uint8Array {
  return new Uint8Array(arr);
}

/**
 * Adjust 3DES key parity to odd parity per ICAO 9303 Section 2.4
 * 
 * CRITICAL FAILURE POINT 1:
 * DES/3DES keys require each byte to have odd parity (odd number of '1' bits).
 * The least significant bit (LSB) of each byte is used as a parity bit.
 * 
 * Algorithm:
 * - Count the number of '1' bits in the 7 most significant bits (bits 1-7)
 * - If count is even, set LSB to 1 (to make total count odd)
 * - If count is odd, set LSB to 0 (to keep total count odd)
 * 
 * Without this adjustment, the effective key used by the chip's hardware crypto
 * will differ from the key used by the software, causing authentication failure.
 * 
 * @param keyBuffer - 8 or 16 byte DES/3DES key
 * @returns Key with odd parity adjusted
 */
export function adjustParity(keyBuffer: Uint8Array): Uint8Array {
  const adjustedKey = new Uint8Array(keyBuffer.length);
  
  for (let i = 0; i < keyBuffer.length; i++) {
    const byte = keyBuffer[i];
    
    // Count the number of '1' bits in the 7 most significant bits (bits 1-7)
    let onesCount = 0;
    for (let bit = 1; bit < 8; bit++) {
      if ((byte >> bit) & 1) {
        onesCount++;
      }
    }
    
    // Adjust LSB (bit 0) for odd parity
    // If onesCount is even, we need LSB=1 to make the total odd
    // If onesCount is odd, we need LSB=0 to keep the total odd
    if (onesCount % 2 === 0) {
      // Even count - set LSB to 1
      adjustedKey[i] = (byte & 0xFE) | 0x01;
    } else {
      // Odd count - set LSB to 0
      adjustedKey[i] = byte & 0xFE;
    }
  }
  
  return adjustedKey;
}

/**
 * 3DES encryption in CBC mode using react-native-quick-crypto
 * 
 * Per ICAO 9303, BAC uses 3DES-CBC with:
 * - 16-byte key (expanded to 24 bytes: K1 || K2 || K1)
 * - 8-byte IV
 * - Plaintext must be multiple of 8 bytes
 * - NoPadding (plaintext is already correctly sized)
 * 
 * @param key - 16-byte key (will be expanded to 24 bytes for 3DES)
 * @param iv - 8-byte initialization vector
 * @param plaintext - Data to encrypt (must be multiple of 8 bytes)
 * @returns Encrypted data
 */
export function encrypt3DESCBC(
  key: Uint8Array,
  iv: Uint8Array,
  plaintext: Uint8Array
): Uint8Array {
  if (key.length !== 16) {
    throw new Error('3DES key must be 16 bytes');
  }
  if (iv.length !== 8) {
    throw new Error('3DES IV must be 8 bytes');
  }
  if (plaintext.length % 8 !== 0) {
    throw new Error('Plaintext must be multiple of 8 bytes for 3DES');
  }

  // Expand 16-byte key to 24-byte 3DES key: K1 (8) || K2 (8) || K1 (8)
  const k1 = key.slice(0, 8);
  const k2 = key.slice(8, 16);
  const expandedKey = new Uint8Array(24);
  expandedKey.set(k1, 0);   // K1
  expandedKey.set(k2, 8);   // K2
  expandedKey.set(k1, 16);  // K1 (again)

  // Create cipher with 3DES-EDE-CBC (EDE = Encrypt-Decrypt-Encrypt)
  const cipher = QuickCrypto.createCipheriv('des-ede3-cbc', Buffer.from(expandedKey), Buffer.from(iv));
  cipher.setAutoPadding(false); // CRITICAL: No padding for BAC

  // Encrypt
  const encrypted = Buffer.concat([
    cipher.update(Buffer.from(plaintext)) as any,
    cipher.final() as any
  ]);

  return new Uint8Array(encrypted);
}

/**
 * 3DES decryption in CBC mode using react-native-quick-crypto
 * 
 * @param key - 16-byte key (will be expanded to 24 bytes for 3DES)
 * @param iv - 8-byte initialization vector
 * @param ciphertext - Data to decrypt (must be multiple of 8 bytes)
 * @returns Decrypted data
 */
export function decrypt3DESCBC(
  key: Uint8Array,
  iv: Uint8Array,
  ciphertext: Uint8Array
): Uint8Array {
  if (key.length !== 16) {
    throw new Error('3DES key must be 16 bytes');
  }
  if (iv.length !== 8) {
    throw new Error('3DES IV must be 8 bytes');
  }
  if (ciphertext.length % 8 !== 0) {
    throw new Error('Ciphertext must be multiple of 8 bytes for 3DES');
  }

  // Expand 16-byte key to 24-byte 3DES key: K1 (8) || K2 (8) || K1 (8)
  const k1 = key.slice(0, 8);
  const k2 = key.slice(8, 16);
  const expandedKey = new Uint8Array(24);
  expandedKey.set(k1, 0);
  expandedKey.set(k2, 8);
  expandedKey.set(k1, 16);

  // Create decipher
  const decipher = QuickCrypto.createDecipheriv('des-ede3-cbc', Buffer.from(expandedKey), Buffer.from(iv));
  decipher.setAutoPadding(false); // CRITICAL: No padding for BAC

  // Decrypt
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(ciphertext)) as any,
    decipher.final() as any
  ]);

  return new Uint8Array(decrypted);
}

/**
 * Single DES encryption in ECB mode (for Retail MAC)
 * 
 * Note: react-native-quick-crypto doesn't support single DES ('des-ecb' or 'des-cbc').
 * We implement single DES using 3DES with the key repeated three times (K||K||K),
 * which is cryptographically equivalent to single DES encryption.
 * 
 * @param key - 8-byte DES key
 * @param block - 8-byte block to encrypt
 * @returns Encrypted 8-byte block
 */
function desEncryptECB(key: Uint8Array, block: Uint8Array): Uint8Array {
  if (key.length !== 8 || block.length !== 8) {
    throw new Error('DES key and block must be 8 bytes');
  }

  // Implement single DES using 3DES with K||K||K
  // This is cryptographically equivalent to single DES
  const expandedKey = new Uint8Array(24);
  expandedKey.set(key, 0);   // K
  expandedKey.set(key, 8);   // K (same)
  expandedKey.set(key, 16);  // K (same)

  // Use 3DES-CBC with zero IV for single block (equivalent to ECB)
  const zeroIV = Buffer.alloc(8);
  const cipher = QuickCrypto.createCipheriv('des-ede3-cbc', Buffer.from(expandedKey), zeroIV);
  cipher.setAutoPadding(false);

  const encrypted = Buffer.concat([
    cipher.update(Buffer.from(block)) as any,
    cipher.final() as any
  ]);

  return Uint8Array.from(encrypted) as Uint8Array;
}

/**
 * 3DES encryption in ECB mode (for Retail MAC last block)
 * 
 * Note: react-native-quick-crypto doesn't support 'des-ede3-ecb', so we use 'des-ede3-cbc'
 * with a zero IV for single-block encryption, which is equivalent to ECB.
 * 
 * @param key - 16-byte key (will be expanded to 24 bytes)
 * @param block - 8-byte block to encrypt
 * @returns Encrypted 8-byte block
 */
function des3EncryptECB(key: Uint8Array, block: Uint8Array): Uint8Array {
  if (key.length !== 16 || block.length !== 8) {
    throw new Error('3DES key must be 16 bytes, block must be 8 bytes');
  }

  // Expand 16-byte key to 24-byte 3DES key
  const k1 = key.slice(0, 8);
  const k2 = key.slice(8, 16);
  const expandedKey = new Uint8Array(24);
  expandedKey.set(k1, 0);
  expandedKey.set(k2, 8);
  expandedKey.set(k1, 16);

  // Use 3DES-CBC with zero IV for single block (equivalent to ECB)
  const zeroIV = Buffer.alloc(8);
  const cipher = QuickCrypto.createCipheriv('des-ede3-cbc', Buffer.from(expandedKey), zeroIV);
  cipher.setAutoPadding(false);

  const encrypted = Buffer.concat([
    cipher.update(Buffer.from(block)) as any,
    cipher.final() as any
  ]);

  return Uint8Array.from(encrypted) as Uint8Array;
}

/**
 * Calculate Retail MAC (ISO 9797-1 Algorithm 3) using 3DES
 * 
 * CRITICAL FAILURE POINT 2:
 * Retail MAC is NOT a standard HMAC. It's a specific CBC-MAC variant defined in ISO 9797-1.
 * 
 * Algorithm:
 * 1. Apply ISO 9797-1 Padding Method 2:
 *    - Append byte 0x80
 *    - Append 0x00 bytes until length is multiple of 8
 * 2. Process blocks 1 to N-1 with single DES using K1 in CBC mode
 * 3. Process last block (N) with 3DES: Encrypt(K1) -> Decrypt(K2) -> Encrypt(K1)
 * 4. Return final 8-byte MAC
 * 
 * This is the EXACT algorithm required by ICAO 9303 BAC.
 * Using HMAC-SHA1 or standard CBC-MAC will cause authentication failure.
 * 
 * @param key - 16-byte MAC key (K1 || K2)
 * @param data - Data to calculate MAC for (will be padded)
 * @returns 8-byte MAC
 */
export function calculateCBCMAC(
  key: Uint8Array,
  data: Uint8Array
): Uint8Array {
  if (key.length !== 16) {
    throw new Error('MAC key must be 16 bytes');
  }

  // Step 1: Apply ISO 9797-1 Padding Method 2
  // Append 0x80, then pad with 0x00 to make length multiple of 8
  const paddingLength = 8 - ((data.length + 1) % 8);
  const totalPaddingLength = 1 + paddingLength; // 0x80 + 0x00 bytes
  const paddedData = new Uint8Array(data.length + totalPaddingLength);
  
  // Copy original data
  paddedData.set(data, 0);
  
  // Add 0x80 byte
  paddedData[data.length] = 0x80;
  
  // Remaining bytes are already 0x00 (default for new Uint8Array)
  // Final length is now a multiple of 8
  
  console.log('Retail MAC input (original):', bytesToHex(data));
  console.log('Retail MAC input (padded):', bytesToHex(paddedData));
  console.log('Padding added:', totalPaddingLength, 'bytes');

  // Extract K1 and K2 from the 16-byte key
  const k1 = key.slice(0, 8);
  // Note: k2 is implicitly used via the 16-byte key in des3EncryptECB for the last block

  // Initialize MAC with zeros (8 bytes) - this is the IV for CBC
  let mac: Uint8Array = new Uint8Array(8);

  // Split padded data into 8-byte blocks
  const blockCount = paddedData.length / 8;
  console.log('Total blocks for Retail MAC:', blockCount);
  
  for (let i = 0; i < blockCount; i++) {
    const block = paddedData.slice(i * 8, (i + 1) * 8);
    
    // XOR block with current MAC (CBC chaining)
    const xored = new Uint8Array(8);
    for (let j = 0; j < 8; j++) {
      xored[j] = block[j] ^ mac[j];
    }
    
    // For Retail MAC:
    // - Use single DES with K1 for blocks 1 to N-1
    // - For last block (N), use 3DES: E_K1(D_K2(E_K1(data)))
    const isLastBlock = (i === blockCount - 1);
    
    if (isLastBlock) {
      // Last block: Use 3DES (Retail MAC)
      console.log('Processing last block with 3DES (Retail MAC)');
      mac = des3EncryptECB(key, xored);
    } else {
      // Not last block: Use single DES with K1
      console.log(`Processing block ${i + 1}/${blockCount} with single DES`);
      mac = desEncryptECB(k1, xored);
    }
  }
  
  console.log('Retail MAC result:', bytesToHex(mac));
  return mac;
}

/**
 * Generates a random byte array using native crypto
 */
export function generateRandomBytes(length: number): Uint8Array {
  return new Uint8Array(QuickCrypto.randomBytes(length));
}

/**
 * Derive session keys (KS_ENC and KS_MAC) from ephemeral key material
 * Per ICAO 9303 Section 4.2
 * 
 * After BAC mutual authentication, we derive session keys from:
 * - K_IFD: 16-byte ephemeral key generated by IFD (app)
 * - K_ICC: 16-byte ephemeral key generated by ICC (chip)
 * 
 * Algorithm:
 * 1. KS_Seed = K_IFD XOR K_ICC (16 bytes)
 * 2. KS_ENC = SHA-1(KS_Seed || C0) truncated to 16 bytes
 * 3. KS_MAC = SHA-1(KS_Seed || C1) truncated to 16 bytes
 * 4. Apply parity adjustment to both session keys
 * 
 * @param kIfd - 16-byte ephemeral key from IFD
 * @param kIcc - 16-byte ephemeral key from ICC
 * @returns Session keys { ksEnc, ksMac }
 */
export function deriveSessionKeys(
  kIfd: Uint8Array,
  kIcc: Uint8Array
): { ksEnc: Uint8Array; ksMac: Uint8Array } {
  if (kIfd.length !== 16 || kIcc.length !== 16) {
    throw new Error('Ephemeral keys must be 16 bytes each');
  }

  // Step 1: XOR the ephemeral keys to get session seed
  const ksSeed = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    ksSeed[i] = kIfd[i] ^ kIcc[i];
  }
  
  console.log('=== Session Key Derivation ===');
  console.log('K_IFD:', bytesToHex(kIfd));
  console.log('K_ICC:', bytesToHex(kIcc));
  console.log('KS_Seed (K_IFD XOR K_ICC):', bytesToHex(ksSeed));

  // Step 2 & 3: Derive KS_ENC and KS_MAC using KDF (same as master key derivation)
  const C0 = new Uint8Array([0x00, 0x00, 0x00, 0x01]);
  const C1 = new Uint8Array([0x00, 0x00, 0x00, 0x02]);

  // KS_ENC_raw = SHA-1(KS_Seed || C0) truncated to 16 bytes
  const ksEncInput = new Uint8Array(20);
  ksEncInput.set(ksSeed, 0);
  ksEncInput.set(C0, 16);
  const ksEncHash = QuickCrypto.createHash('sha1').update(Buffer.from(ksEncInput) as any).digest();
  const ksEncRaw = new Uint8Array(ksEncHash.slice(0, 16));

  // KS_MAC_raw = SHA-1(KS_Seed || C1) truncated to 16 bytes
  const ksMacInput = new Uint8Array(20);
  ksMacInput.set(ksSeed, 0);
  ksMacInput.set(C1, 16);
  const ksMacHash = QuickCrypto.createHash('sha1').update(Buffer.from(ksMacInput) as any).digest();
  const ksMacRaw = new Uint8Array(ksMacHash.slice(0, 16));

  console.log('KS_ENC_raw (before parity):', bytesToHex(ksEncRaw));
  console.log('KS_MAC_raw (before parity):', bytesToHex(ksMacRaw));

  // Step 4: Apply parity adjustment (CRITICAL!)
  const ksEnc = adjustParity(ksEncRaw);
  const ksMac = adjustParity(ksMacRaw);

  console.log('KS_ENC (after parity):', bytesToHex(ksEnc));
  console.log('KS_MAC (after parity):', bytesToHex(ksMac));
  console.log('=== Session Keys Derived Successfully ===');

  return { ksEnc, ksMac };
}
