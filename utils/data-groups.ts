/**
 * ICAO 9303 Data Group reading
 * 
 * After successful BAC authentication, read various data groups from the ePassport/eID:
 * - EF.COM: Common data elements (lists available DGs)
 * - DG1: MRZ data
 * - DG2: Facial biometric image
 * - DG3: Fingerprint(s) (if available)
 * - etc.
 */

import NfcManager from 'react-native-nfc-manager';
import { hexToBytes } from './crypto';
import { SecureMessagingSession } from './secure-messaging';

/**
 * Select Master File first - required by some eID cards
 */
async function selectMasterFile(): Promise<boolean> {
  try {
    const mfApdu = [0x00, 0xA4, 0x00, 0x0C, 0x02, 0x3F, 0x00];
    const resp = await NfcManager.isoDepHandler.transceive(mfApdu);
    const sw1 = resp[resp.length - 2];
    const sw2 = resp[resp.length - 1];
    
    if (sw1 === 0x90 && sw2 === 0x00) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Read binary file - tries multiple methods for Ecuador eID compatibility
 */
export async function readBinaryFile(
  session: SecureMessagingSession,
  fileId: string
): Promise<Uint8Array> {

  // Method 0: Try PLAIN commands after BAC (some eID cards don't use secure messaging)
  try {
    const fileIdBytes = hexToBytes(fileId);
    const p2Values = [0x0C, 0x04, 0x00];
    for (const p2 of p2Values) {
      const selectApdu = [0x00, 0xA4, 0x02, p2, 0x02, ...Array.from(fileIdBytes)];
      const selectResp = await NfcManager.isoDepHandler.transceive(selectApdu);
      const sw1 = selectResp[selectResp.length - 2];
      const sw2 = selectResp[selectResp.length - 1];
      
      if (sw1 === 0x90 && sw2 === 0x00) {
        return readBinaryFilePlain(fileId);
      }
    }
  } catch {
    // Silent fail
  }

  // Method 1: Try READ BINARY with short FID in secure messaging
  const sfid = parseInt(fileId.slice(2), 16);
  try {
    const shortFidRead = session.buildSecureCommand(
      0x00, 0xB0,
      0x80 | sfid,
      0x00,
      undefined,
      0x04
    );
    const resp = await NfcManager.isoDepHandler.transceive(Array.from(shortFidRead));
    const result = session.parseSecureResponse(new Uint8Array(resp));
    
    if (result.sw1 === 0x90 && result.sw2 === 0x00) {
      return readBinaryFileSecureShortFID(session, sfid);
    }
  } catch {
    // Silent fail
  }

  // Method 2: Try hybrid - Plain SELECT, then Secure READ BINARY
  try {
    const fileIdBytes = hexToBytes(fileId);
    const selectApdu = [0x00, 0xA4, 0x02, 0x0C, 0x02, ...Array.from(fileIdBytes)];
    const selectResp = await NfcManager.isoDepHandler.transceive(selectApdu);
    const sw1 = selectResp[selectResp.length - 2];
    const sw2 = selectResp[selectResp.length - 1];
    
    if (sw1 === 0x90 && sw2 === 0x00) {
      return readBinaryFileSecureDirect(session);
    }
  } catch {
    // Silent fail
  }

  // Method 3: Try SELECT FILE with secure messaging
  return readBinaryFileSecure(session, fileId);
}

/**
 * Read file using plain (unencrypted) commands
 */
async function readBinaryFilePlain(fileId: string): Promise<Uint8Array> {
  // SELECT FILE
  const fileIdBytes = hexToBytes(fileId);
  const selectApdu = [0x00, 0xA4, 0x02, 0x0C, 0x02, ...Array.from(fileIdBytes)];
  await NfcManager.isoDepHandler.transceive(selectApdu);
  
  // READ BINARY in chunks
  const fileData: number[] = [];
  let offset = 0;
  const maxChunkSize = 224;
  
  while (true) {
    const readApdu = [
      0x00, 0xB0,
      (offset >> 8) & 0xFF, offset & 0xFF,
      maxChunkSize
    ];
    
    const response = await NfcManager.isoDepHandler.transceive(readApdu);
    const sw1 = response[response.length - 2];
    const sw2 = response[response.length - 1];
    
    if (sw1 === 0x90 && sw2 === 0x00) {
      const chunk = response.slice(0, -2);
      fileData.push(...chunk);
      
      if (chunk.length < maxChunkSize) break;
      offset += chunk.length;
    } else if (sw1 === 0x6B && sw2 === 0x00) {
      break; // End of file
    } else {
      throw new Error(`READ BINARY failed: ${sw1.toString(16)} ${sw2.toString(16)}`);
    }
  }
  
  return new Uint8Array(fileData);
}

/**
 * Read file using secure messaging - READ BINARY with short FID
 */
async function readBinaryFileSecureShortFID(
  session: SecureMessagingSession,
  sfid: number
): Promise<Uint8Array> {
  let offset = 0;
  const maxChunkSize = 224;
  const fileData: number[] = [];

  while (true) {
    const readCommand = session.buildSecureCommand(
      0x00, 0xB0,
      0x80 | sfid, // P1 = 0x80 | short FID
      offset & 0xFF, // P2 = offset (low byte only for short FID)
      undefined,
      maxChunkSize
    );

    const readResponse = await NfcManager.isoDepHandler.transceive(
      Array.from(readCommand)
    );

    const readResult = session.parseSecureResponse(new Uint8Array(readResponse));

    if (readResult.sw1 === 0x90 && readResult.sw2 === 0x00) {
      if (readResult.data && readResult.data.length > 0) {
        fileData.push(...Array.from(readResult.data));
        offset += readResult.data.length;
        
        if (readResult.data.length < maxChunkSize) break;
      } else {
        break;
      }
    } else if (readResult.sw1 === 0x6B && readResult.sw2 === 0x00) {
      break;
    } else {
      throw new Error(`READ BINARY failed: ${readResult.sw1.toString(16).padStart(2, '0')} ${readResult.sw2.toString(16).padStart(2, '0')}`);
    }
  }

  return new Uint8Array(fileData);
}

/**
 * Read file using secure messaging - direct READ BINARY (no SELECT)
 */
async function readBinaryFileSecureDirect(
  session: SecureMessagingSession
): Promise<Uint8Array> {
  let offset = 0;
  const maxChunkSize = 224;
  const fileData: number[] = [];

  while (true) {
    const readCommand = session.buildSecureCommand(
      0x00, 0xB0,
      (offset >> 8) & 0xFF,
      offset & 0xFF,
      undefined,
      maxChunkSize
    );

    const readResponse = await NfcManager.isoDepHandler.transceive(
      Array.from(readCommand)
    );

    const readResult = session.parseSecureResponse(new Uint8Array(readResponse));

    if (readResult.sw1 === 0x90 && readResult.sw2 === 0x00) {
      if (readResult.data && readResult.data.length > 0) {
        fileData.push(...Array.from(readResult.data));
        offset += readResult.data.length;
        
        if (readResult.data.length < maxChunkSize) break;
      } else {
        break;
      }
    } else if (readResult.sw1 === 0x6B && readResult.sw2 === 0x00) {
      break;
    } else {
      throw new Error(`READ BINARY failed: ${readResult.sw1.toString(16).padStart(2, '0')} ${readResult.sw2.toString(16).padStart(2, '0')}`);
    }
  }

  return new Uint8Array(fileData);
}

/**
 * Read file using secure messaging
 */
async function readBinaryFileSecure(
  session: SecureMessagingSession,
  fileId: string
): Promise<Uint8Array> {
  const fileIdBytes = hexToBytes(fileId);
  const selectFileCommand = session.buildSecureCommand(
    0x00, 0xA4, 0x02, 0x00,
    fileIdBytes
  );

  const selectResponse = await NfcManager.isoDepHandler.transceive(
    Array.from(selectFileCommand)
  );

  const selectResult = session.parseSecureResponse(new Uint8Array(selectResponse));
  
  if (selectResult.sw1 !== 0x90 || selectResult.sw2 !== 0x00) {
    throw new Error(`SELECT FILE failed: ${selectResult.sw1.toString(16).padStart(2, '0')} ${selectResult.sw2.toString(16).padStart(2, '0')}`);
  }

  // READ BINARY in chunks with secure messaging
  let offset = 0;
  const maxChunkSize = 224;
  const fileData: number[] = [];

  while (true) {
    const readCommand = session.buildSecureCommand(
      0x00, 0xB0,
      (offset >> 8) & 0xFF,
      offset & 0xFF,
      undefined,
      maxChunkSize
    );

    const readResponse = await NfcManager.isoDepHandler.transceive(
      Array.from(readCommand)
    );

    const readResult = session.parseSecureResponse(new Uint8Array(readResponse));

    if (readResult.sw1 === 0x90 && readResult.sw2 === 0x00) {
      if (readResult.data && readResult.data.length > 0) {
        fileData.push(...Array.from(readResult.data));
        offset += readResult.data.length;
        
        if (readResult.data.length < maxChunkSize) break;
      } else {
        break;
      }
    } else if (readResult.sw1 === 0x6B && readResult.sw2 === 0x00) {
      break;
    } else {
      throw new Error(`READ BINARY failed: ${readResult.sw1.toString(16).padStart(2, '0')} ${readResult.sw2.toString(16).padStart(2, '0')}`);
    }
  }

  return new Uint8Array(fileData);
}

/**
 * Parse EF.COM to determine available data groups
 */
export function parseEFCOM(data: Uint8Array): number[] {
  // EF.COM structure: TLV encoded
  // Tag 0x60 or 0x7F60: LDS file
  // Contains tag 0x5C: list of data group tags
  
  const dataGroups: number[] = [];
  let offset = 0;
  
  while (offset < data.length) {
    const tag = data[offset++];
    
    if (offset >= data.length) break;
    
    let length = data[offset++];
    if (length & 0x80) {
      const numLengthBytes = length & 0x7F;
      length = 0;
      for (let i = 0; i < numLengthBytes; i++) {
        length = (length << 8) | data[offset++];
      }
    }
    
    if (tag === 0x5C) {
      for (let i = 0; i < length; i++) {
        const dgTag = data[offset + i];
        if (dgTag >= 0x61 && dgTag <= 0x6F) {
          dataGroups.push(dgTag - 0x60);
        } else if (dgTag >= 0x75 && dgTag <= 0x7F) {
          dataGroups.push(dgTag - 0x60);
        }
      }
      break;
    }
    
    offset += length;
  }
  
  return dataGroups;
}

/**
 * Parse DG1 (MRZ data)
 */
export function parseDG1(data: Uint8Array): string | null {
  // DG1 structure: Tag 0x61, contains tag 0x5F1F with MRZ data
  let offset = 0;
  
  while (offset < data.length) {
    if (data[offset] === 0x5F && data[offset + 1] === 0x1F) {
      offset += 2;
      let length = data[offset++];
      
      if (length & 0x80) {
        const numLengthBytes = length & 0x7F;
        length = 0;
        for (let i = 0; i < numLengthBytes; i++) {
          length = (length << 8) | data[offset++];
        }
      }
      
      const mrzBytes = data.slice(offset, offset + length);
      return new TextDecoder().decode(mrzBytes);
    }
    offset++;
  }
  
  return null;
}

/**
 * Parse DG2 (facial biometric image)
 */
export function parseDG2(data: Uint8Array): Uint8Array | null {
  // DG2 structure: Tag 0x75, contains biometric template
  // Contains tag 0x5F2E or 0x7F2E with image data
  let offset = 0;
  
  while (offset < data.length - 1) {
    if ((data[offset] === 0x5F && data[offset + 1] === 0x2E) ||
        (data[offset] === 0x7F && data[offset + 1] === 0x2E)) {
      offset += 2;
      let length = data[offset++];
      
      if (length & 0x80) {
        const numLengthBytes = length & 0x7F;
        length = 0;
        for (let i = 0; i < numLengthBytes; i++) {
          length = (length << 8) | data[offset++];
        }
      }
      
      // Skip biometric header, look for image data
      // Typically starts with JPEG2000 magic bytes or similar
      return data.slice(offset, offset + length);
    }
    offset++;
  }
  
  return null;
}
