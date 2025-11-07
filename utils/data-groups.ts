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
import { bytesToHex, hexToBytes } from './crypto';
import { SecureMessagingSession } from './secure-messaging';

/**
 * Read a binary file from the chip using SELECT FILE and READ BINARY commands
 * 
 * @param session - Secure messaging session
 * @param fileId - File identifier (e.g., '011E' for EF.COM, '0101' for DG1)
 * @returns File contents
 */
export async function readBinaryFile(
  session: SecureMessagingSession,
  fileId: string
): Promise<Uint8Array> {
  console.log(`\n📄 Reading file ${fileId}...`);

  // Step 1: SELECT FILE
  // P1=0x02: select EF by file identifier under current DF
  // P2=0x0C: first or only occurrence, return FCI
  const fileIdBytes = hexToBytes(fileId);
  console.log(`Selecting file with ID: ${fileId} (${fileIdBytes.length} bytes)`);
  
  const selectFileCommand = session.buildSecureCommand(
    0x00, // CLA
    0xA4, // INS (SELECT FILE)
    0x02, // P1 (select EF by file identifier)
    0x0C, // P2 (first or only occurrence, return FCI)
    fileIdBytes // File ID (2 bytes)
  );

  console.log('Sending SELECT FILE command...');
  const selectResponse = await NfcManager.isoDepHandler.transceive(
    Array.from(selectFileCommand)
  );

  const selectResult = session.parseSecureResponse(new Uint8Array(selectResponse));
  console.log(`SELECT FILE response: SW=${selectResult.sw1.toString(16).padStart(2, '0')} ${selectResult.sw2.toString(16).padStart(2, '0')}`);

  if (selectResult.sw1 !== 0x90 || selectResult.sw2 !== 0x00) {
    throw new Error(`SELECT FILE failed: ${selectResult.sw1.toString(16).padStart(2, '0')} ${selectResult.sw2.toString(16).padStart(2, '0')}`);
  }

  // Step 2: READ BINARY in chunks
  let offset = 0;
  const maxChunkSize = 224; // Safe chunk size for NFC
  const fileData: number[] = [];

  while (true) {
    const readCommand = session.buildSecureCommand(
      0x00, // CLA
      0xB0, // INS (READ BINARY)
      (offset >> 8) & 0xFF, // P1 (offset high byte)
      offset & 0xFF, // P2 (offset low byte)
      undefined, // No command data
      maxChunkSize // Le (expected response length)
    );

    console.log(`Reading ${maxChunkSize} bytes from offset ${offset}...`);
    const readResponse = await NfcManager.isoDepHandler.transceive(
      Array.from(readCommand)
    );

    const readResult = session.parseSecureResponse(new Uint8Array(readResponse));

    if (readResult.sw1 === 0x90 && readResult.sw2 === 0x00) {
      // Success
      if (readResult.data && readResult.data.length > 0) {
        fileData.push(...Array.from(readResult.data));
        offset += readResult.data.length;

        // If we got less than requested, we've reached EOF
        if (readResult.data.length < maxChunkSize) {
          break;
        }
      } else {
        break;
      }
    } else if (readResult.sw1 === 0x6B && readResult.sw2 === 0x00) {
      // Wrong parameters (offset beyond EOF)
      break;
    } else if (readResult.sw1 === 0x62 && readResult.sw2 === 0x82) {
      // End of file reached with warning
      if (readResult.data && readResult.data.length > 0) {
        fileData.push(...Array.from(readResult.data));
      }
      break;
    } else {
      throw new Error(`READ BINARY failed: ${readResult.sw1.toString(16).padStart(2, '0')} ${readResult.sw2.toString(16).padStart(2, '0')}`);
    }
  }

  console.log(`✅ Read ${fileData.length} bytes from file ${fileId}`);
  return new Uint8Array(fileData);
}

/**
 * Parse EF.COM to find available data groups
 */
export function parseEFCOM(data: Uint8Array): number[] {
  console.log('\n📋 Parsing EF.COM...');
  console.log('Data:', bytesToHex(data));

  const dataGroups: number[] = [];

  // EF.COM structure (simplified):
  // Tag 60 (Application Template)
  //   Tag 5F01 (LDS version)
  //   Tag 5F36 (Unicode version)
  //   Tag 5C (Tag list) - contains DG tags
  
  let offset = 0;
  while (offset < data.length) {
    const tag = data[offset++];
    
    if (tag === 0x5C) {
      // Tag list - contains DG numbers
      const length = data[offset++];
      for (let i = 0; i < length; i++) {
        const dgTag = data[offset++];
        if (dgTag >= 0x61 && dgTag <= 0x7F) {
          // DG tags are 61 (DG1) to 6F (DG15), 70 (DG16)
          const dgNumber = dgTag - 0x60;
          dataGroups.push(dgNumber);
        }
      }
      break;
    } else {
      // Skip this tag
      const length = data[offset++];
      offset += length;
    }
  }

  console.log('Available data groups:', dataGroups);
  return dataGroups;
}

/**
 * Parse DG2 (facial biometric)
 * Returns JPEG2000 image data
 */
export function parseDG2(data: Uint8Array): Uint8Array | null {
  console.log('\n👤 Parsing DG2 (facial biometric)...');
  console.log('Data length:', data.length);

  // DG2 structure (simplified):
  // Tag 75 (Biometric Information Template Group Template)
  //   Tag 7F61 (Biometric Information Template)
  //     Tag 02 (Number of instances)
  //     Tag 7F60 (Biometric Information)
  //       Tag A1 (Biometric Header Template)
  //       Tag 5F2E (Biometric Data Block)
  //         JPEG2000 image data

  try {
    let offset = 0;

    // Find tag 5F2E (Biometric Data Block)
    while (offset < data.length - 2) {
      if (data[offset] === 0x5F && data[offset + 1] === 0x2E) {
        offset += 2;
        // Read length
        let length = data[offset++];
        if (length > 127) {
          const numBytes = length & 0x7F;
          length = 0;
          for (let i = 0; i < numBytes; i++) {
            length = (length << 8) | data[offset++];
          }
        }
        
        // Extract image data
        const imageData = data.slice(offset, offset + length);
        console.log(`✅ Found JPEG2000 image: ${imageData.length} bytes`);
        console.log('First 20 bytes:', bytesToHex(imageData.slice(0, 20)));
        
        return imageData;
      }
      offset++;
    }

    console.warn('⚠️ Could not find biometric data in DG2');
    return null;
  } catch (error) {
    console.error('Error parsing DG2:', error);
    return null;
  }
}

/**
 * Parse DG1 (MRZ data)
 */
export function parseDG1(data: Uint8Array): string | null {
  console.log('\n📝 Parsing DG1 (MRZ)...');
  
  try {
    // DG1 structure: Tag 61, Length, Tag 5F1F, Length, MRZ data
    let offset = 0;
    
    // Skip outer tag 61
    if (data[offset] === 0x61) {
      offset++;
      // Skip length
      let length = data[offset++];
      if (length > 127) {
        const numBytes = length & 0x7F;
        offset += numBytes;
      }
    }
    
    // Find tag 5F1F
    if (data[offset] === 0x5F && data[offset + 1] === 0x1F) {
      offset += 2;
      let length = data[offset++];
      if (length > 127) {
        const numBytes = length & 0x7F;
        length = 0;
        for (let i = 0; i < numBytes; i++) {
          length = (length << 8) | data[offset++];
        }
      }
      
      // Extract MRZ data (ASCII)
      const mrzData = data.slice(offset, offset + length);
      const mrzString = new TextDecoder('ascii').decode(mrzData);
      console.log('MRZ:', mrzString);
      return mrzString;
    }
    
    return null;
  } catch (error) {
    console.error('Error parsing DG1:', error);
    return null;
  }
}

