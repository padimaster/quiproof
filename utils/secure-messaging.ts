/**
 * ICAO 9303 Secure Messaging implementation
 * 
 * After successful BAC authentication, all communication with the chip must use
 * secure messaging with the session keys (KS_ENC, KS_MAC) to ensure confidentiality
 * and integrity.
 * 
 * Protocol: ISO/IEC 7816-4 Secure Messaging
 */

import {
    bytesToHex,
    calculateCBCMAC,
    decrypt3DESCBC,
    encrypt3DESCBC
} from './crypto';

/**
 * Secure Messaging Context
 * Maintains session state for secure communication
 */
export class SecureMessagingSession {
  private ksEnc: Uint8Array;
  private ksMac: Uint8Array;
  private ssc: Uint8Array; // Send Sequence Counter (8 bytes)

  constructor(ksEnc: Uint8Array, ksMac: Uint8Array, initialSSC: Uint8Array) {
    if (ksEnc.length !== 16 || ksMac.length !== 16) {
      throw new Error('Session keys must be 16 bytes each');
    }
    if (initialSSC.length !== 8) {
      throw new Error('SSC must be 8 bytes');
    }

    this.ksEnc = ksEnc;
    this.ksMac = ksMac;
    this.ssc = new Uint8Array(initialSSC); // Copy to avoid mutation
  }

  /**
   * Increment Send Sequence Counter
   * SSC is incremented before each command/response
   */
  private incrementSSC(): void {
    for (let i = this.ssc.length - 1; i >= 0; i--) {
      if (this.ssc[i] === 0xFF) {
        this.ssc[i] = 0x00;
      } else {
        this.ssc[i]++;
        break;
      }
    }
  }

  /**
   * Apply ISO 9797-1 Padding Method 2
   * Append 0x80, then pad with 0x00 to reach multiple of 8 bytes
   */
  private padData(data: Uint8Array): Uint8Array {
    const paddingLength = 8 - ((data.length + 1) % 8);
    const totalLength = data.length + 1 + paddingLength;
    const padded = new Uint8Array(totalLength);
    padded.set(data, 0);
    padded[data.length] = 0x80;
    // Remaining bytes are already 0x00
    return padded;
  }

  /**
   * Remove ISO 9797-1 Padding Method 2
   */
  private unpadData(data: Uint8Array): Uint8Array {
    let paddingStart = data.length - 1;
    while (paddingStart >= 0 && data[paddingStart] === 0x00) {
      paddingStart--;
    }
    if (paddingStart < 0 || data[paddingStart] !== 0x80) {
      throw new Error('Invalid padding');
    }
    return data.slice(0, paddingStart);
  }

  /**
   * Build secure command APDU per ICAO 9303 Section 9.8.3
   * 
   * @param cla - Class byte
   * @param ins - Instruction byte
   * @param p1 - Parameter 1
   * @param p2 - Parameter 2
   * @param data - Command data (optional)
   * @param le - Expected response length (optional)
   * @returns Protected APDU
   */
  buildSecureCommand(
    cla: number,
    ins: number,
    p1: number,
    p2: number,
    data?: Uint8Array,
    le?: number
  ): Uint8Array {
    console.log('\n🔐 Building Secure Command...');
    console.log(`  CLA=${cla.toString(16).padStart(2, '0')} INS=${ins.toString(16).padStart(2, '0')} P1=${p1.toString(16).padStart(2, '0')} P2=${p2.toString(16).padStart(2, '0')}`);

    // Increment SSC
    this.incrementSSC();
    console.log('  SSC (incremented):', bytesToHex(this.ssc));

    // For MAC calculation, use original CLA (without SM bits)
    const cmdHeaderForMAC = new Uint8Array([cla, ins, p1, p2]);
    // For actual APDU, use CLA with SM bits set
    const cmdHeaderForAPDU = new Uint8Array([cla | 0x0C, ins, p1, p2]);
    
    let do87: Uint8Array | null = null;
    let do97: Uint8Array | null = null;

    // Build DO'87 (encrypted data) if command has data
    if (data && data.length > 0) {
      console.log('  Command data:', bytesToHex(data));
      
      // Pad data
      const paddedData = this.padData(data);
      console.log('  Padded data:', bytesToHex(paddedData));

      // Encrypt with KS_ENC using zero IV
      const zeroIV = new Uint8Array(8);
      const encryptedData = encrypt3DESCBC(this.ksEnc, zeroIV, paddedData);
      console.log('  Encrypted data:', bytesToHex(encryptedData));

      // Build DO'87: tag (87) + length + 01 + encrypted data
      do87 = new Uint8Array(1 + this.encodeLengthBER(encryptedData.length + 1).length + 1 + encryptedData.length);
      let offset = 0;
      do87[offset++] = 0x87;
      const lenBytes = this.encodeLengthBER(encryptedData.length + 1);
      do87.set(lenBytes, offset);
      offset += lenBytes.length;
      do87[offset++] = 0x01; // Padding indicator
      do87.set(encryptedData, offset);
      
      console.log('  DO\'87:', bytesToHex(do87));
    }

    // Build DO'97 (Le) if expected length is specified
    if (le !== undefined) {
      do97 = new Uint8Array([0x97, 0x01, le === 256 ? 0x00 : le]);
      console.log('  DO\'97:', bytesToHex(do97));
    }

    // Build M for MAC calculation: SSC || CmdHeader (original CLA) || DO87 || DO97
    const mLength = 8 + 4 + (do87 ? do87.length : 0) + (do97 ? do97.length : 0);
    const m = new Uint8Array(mLength);
    let mOffset = 0;
    m.set(this.ssc, mOffset);
    mOffset += 8;
    m.set(cmdHeaderForMAC, mOffset); // Use original CLA for MAC
    mOffset += 4;
    if (do87) {
      m.set(do87, mOffset);
      mOffset += do87.length;
    }
    if (do97) {
      m.set(do97, mOffset);
      mOffset += do97.length;
    }

    console.log('  M (for MAC):', bytesToHex(m));
    console.log('  Note: MAC uses original CLA (no SM bits):', bytesToHex(cmdHeaderForMAC));

    // Calculate MAC
    const mac = calculateCBCMAC(this.ksMac, m);
    console.log('  MAC (full):', bytesToHex(mac));

    // Build DO'8E (MAC): tag (8E) + length + MAC
    const do8e = new Uint8Array([0x8E, 0x08, ...mac]);
    console.log('  DO\'8E:', bytesToHex(do8e));

    // Build protected APDU: CmdHeader || Lc || DO87 || DO97 || DO8E || Le
    const dataLength = (do87 ? do87.length : 0) + (do97 ? do97.length : 0) + do8e.length;
    
    // For secure messaging, always include Le=0x00 at the end
    // This makes it a Case 4 APDU (command data + response expected)
    const needsLeAtEnd = true;
    
    const protectedAPDU = new Uint8Array(4 + 1 + dataLength + (needsLeAtEnd ? 1 : 0));
    let apduOffset = 0;

    protectedAPDU.set(cmdHeaderForAPDU, apduOffset); // Use CLA with SM bits for APDU
    apduOffset += 4;
    protectedAPDU[apduOffset++] = dataLength;
    
    if (do87) {
      protectedAPDU.set(do87, apduOffset);
      apduOffset += do87.length;
    }
    if (do97) {
      protectedAPDU.set(do97, apduOffset);
      apduOffset += do97.length;
    }
    protectedAPDU.set(do8e, apduOffset);
    apduOffset += do8e.length;
    
    if (needsLeAtEnd) {
      protectedAPDU[apduOffset] = 0x00; // Le = 256 bytes expected
    }

    console.log('  Protected APDU:', bytesToHex(protectedAPDU));
    console.log('  APDU breakdown:');
    console.log(`    CLA INS P1 P2: ${bytesToHex(protectedAPDU.slice(0, 4))}`);
    console.log(`    Lc: ${protectedAPDU[4].toString(16).padStart(2, '0')}`);
    console.log(`    Data (${dataLength} bytes): ${bytesToHex(protectedAPDU.slice(5, 5 + dataLength))}`);
    if (needsLeAtEnd) {
      console.log(`    Le: ${protectedAPDU[protectedAPDU.length - 1].toString(16).padStart(2, '0')}`);
    }
    return protectedAPDU;
  }

  /**
   * Parse secure response APDU
   * 
   * @param response - Response APDU from chip (including SW1 SW2)
   * @returns Decrypted response data and status
   */
  parseSecureResponse(response: Uint8Array): { data: Uint8Array | null; sw1: number; sw2: number } {
    console.log('\n🔐 Parsing Secure Response...');
    console.log('  Response:', bytesToHex(response));

    if (response.length < 2) {
      throw new Error('Response too short');
    }

    // Extract SW1 SW2
    const sw1 = response[response.length - 2];
    const sw2 = response[response.length - 1];
    console.log(`  SW: ${sw1.toString(16).padStart(2, '0')} ${sw2.toString(16).padStart(2, '0')}`);

    // Increment SSC for response
    this.incrementSSC();
    console.log('  SSC (incremented):', bytesToHex(this.ssc));

    if (sw1 !== 0x90 || sw2 !== 0x00) {
      // Error response - might still have secure messaging in some cases
      // but for simplicity, return error without parsing
      console.warn(`  ⚠️ Error response: ${sw1.toString(16).padStart(2, '0')} ${sw2.toString(16).padStart(2, '0')}`);
      return { data: null, sw1, sw2 };
    }

    const responseData = response.slice(0, response.length - 2);
    if (responseData.length === 0) {
      return { data: new Uint8Array(0), sw1, sw2 };
    }

    // Parse DO'87, DO'99, DO'8E
    let do87Data: Uint8Array | null = null;
    let do99Data: Uint8Array | null = null;
    let do8eData: Uint8Array | null = null;

    let offset = 0;
    while (offset < responseData.length) {
      const tag = responseData[offset++];
      const { length, bytesRead } = this.decodeLengthBER(responseData.slice(offset));
      offset += bytesRead;
      const value = responseData.slice(offset, offset + length);
      offset += length;

      if (tag === 0x87) {
        do87Data = value;
        console.log('  DO\'87:', bytesToHex(value));
      } else if (tag === 0x99) {
        do99Data = value;
        console.log('  DO\'99:', bytesToHex(value));
      } else if (tag === 0x8E) {
        do8eData = value;
        console.log('  DO\'8E:', bytesToHex(value));
      }
    }

    // Verify MAC
    if (!do8eData) {
      throw new Error('No MAC in response');
    }

    // Build M for MAC verification: SSC || DO87 || DO99
    const mLength = 8 + (do87Data ? 1 + this.encodeLengthBER(do87Data.length).length + do87Data.length : 0) + (do99Data ? 1 + this.encodeLengthBER(do99Data.length).length + do99Data.length : 0);
    const m = new Uint8Array(mLength);
    let mOffset = 0;
    m.set(this.ssc, mOffset);
    mOffset += 8;
    
    if (do87Data) {
      m[mOffset++] = 0x87;
      const lenBytes = this.encodeLengthBER(do87Data.length);
      m.set(lenBytes, mOffset);
      mOffset += lenBytes.length;
      m.set(do87Data, mOffset);
      mOffset += do87Data.length;
    }
    
    if (do99Data) {
      m[mOffset++] = 0x99;
      const lenBytes = this.encodeLengthBER(do99Data.length);
      m.set(lenBytes, mOffset);
      mOffset += lenBytes.length;
      m.set(do99Data, mOffset);
      mOffset += do99Data.length;
    }

    console.log('  M (for MAC verify):', bytesToHex(m));

    const calculatedMAC = calculateCBCMAC(this.ksMac, m);
    console.log('  Calculated MAC:', bytesToHex(calculatedMAC));
    console.log('  Received MAC:', bytesToHex(do8eData));

    // Compare MACs
    if (calculatedMAC.length !== do8eData.length) {
      throw new Error('MAC length mismatch');
    }
    for (let i = 0; i < calculatedMAC.length; i++) {
      if (calculatedMAC[i] !== do8eData[i]) {
        throw new Error('MAC verification failed');
      }
    }
    console.log('  ✅ MAC verified');

    // Decrypt DO'87 if present
    let decryptedData: Uint8Array | null = null;
    if (do87Data && do87Data.length > 0) {
      // Skip padding indicator byte
      const encryptedData = do87Data.slice(1);
      console.log('  Encrypted data:', bytesToHex(encryptedData));

      const zeroIV = new Uint8Array(8);
      const decrypted = decrypt3DESCBC(this.ksEnc, zeroIV, encryptedData);
      console.log('  Decrypted (padded):', bytesToHex(decrypted));

      decryptedData = this.unpadData(decrypted);
      console.log('  Decrypted (unpadded):', bytesToHex(decryptedData));
    }

    return { data: decryptedData, sw1, sw2 };
  }

  /**
   * Encode length in BER-TLV format
   */
  private encodeLengthBER(length: number): Uint8Array {
    if (length < 128) {
      return new Uint8Array([length]);
    } else if (length < 256) {
      return new Uint8Array([0x81, length]);
    } else {
      return new Uint8Array([0x82, (length >> 8) & 0xFF, length & 0xFF]);
    }
  }

  /**
   * Decode length in BER-TLV format
   */
  private decodeLengthBER(data: Uint8Array): { length: number; bytesRead: number } {
    const firstByte = data[0];
    if ((firstByte & 0x80) === 0) {
      return { length: firstByte, bytesRead: 1 };
    } else {
      const numBytes = firstByte & 0x7F;
      let length = 0;
      for (let i = 0; i < numBytes; i++) {
        length = (length << 8) | data[1 + i];
      }
      return { length, bytesRead: 1 + numBytes };
    }
  }
}

/**
 * Initialize SSC from BAC authentication data
 * SSC = RND.IC (last 4 bytes) || RND.IFD (last 4 bytes)
 */
export function initializeSSC(rndIC: Uint8Array, rndIFD: Uint8Array): Uint8Array {
  if (rndIC.length !== 8 || rndIFD.length !== 8) {
    throw new Error('RND.IC and RND.IFD must be 8 bytes each');
  }

  const ssc = new Uint8Array(8);
  ssc.set(rndIC.slice(4, 8), 0);
  ssc.set(rndIFD.slice(4, 8), 4);

  console.log('SSC initialized:', bytesToHex(ssc));
  return ssc;
}

