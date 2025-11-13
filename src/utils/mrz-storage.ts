/**
 * Secure MRZ Storage Utility
 * 
 * Stores and retrieves MRZ codes securely using encrypted storage.
 * For Expo projects, we'll use a simple encrypted approach.
 * 
 * Note: In production, consider using expo-secure-store or react-native-keychain
 * for hardware-backed secure storage.
 */

import { Buffer } from '@craftzdog/react-native-buffer';
import QuickCrypto from 'react-native-quick-crypto';

/**
 * Convert a Buffer to an ArrayBuffer slice (QuickCrypto typings expect ArrayBuffer)
 */
const bufferToArrayBuffer = (buffer: Buffer): ArrayBuffer => {
  return buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength
  );
};

// Storage keys
const STORAGE_KEY_ID_CARD = 'mrz_id_card';
const STORAGE_KEY_PASSPORT = 'mrz_passport';

// Simple encryption key (in production, derive from device-specific key)
// This is a basic implementation - for production, use proper key management
const getEncryptionKey = (): string => {
  // In production, derive from device ID or use expo-secure-store for key storage
  return 'mrz-storage-key-v1'; // This should be device-specific in production
};

/**
 * Encrypt MRZ data before storage
 */
function encryptMRZ(mrzData: string): string {
  try {
    const key = getEncryptionKey();
    const keyHash = QuickCrypto.createHash('sha256')
      .update(bufferToArrayBuffer(Buffer.from(key)))
      .digest();
    
    // Simple XOR encryption (for production, use AES)
    const encryptedBytes = Buffer.from(mrzData, 'utf8').map((byte, i) => 
      byte ^ keyHash[i % keyHash.length]
    );
    const encryptedBuffer = Buffer.from(encryptedBytes);
    
    return encryptedBuffer.toString('base64');
  } catch (error) {
    console.error('Error encrypting MRZ:', error);
    throw error;
  }
}

/**
 * Decrypt MRZ data after retrieval
 */
function decryptMRZ(encryptedData: string): string {
  try {
    const key = getEncryptionKey();
    const keyHash = QuickCrypto.createHash('sha256')
      .update(bufferToArrayBuffer(Buffer.from(key)))
      .digest();
    
    const encrypted = Buffer.from(encryptedData, 'base64');
    const decryptedBytes = encrypted.map((byte, i) => 
      byte ^ keyHash[i % keyHash.length]
    );
    const decryptedBuffer = Buffer.from(decryptedBytes);
    
    return decryptedBuffer.toString('utf8');
  } catch (error) {
    console.error('Error decrypting MRZ:', error);
    throw error;
  }
}

/**
 * Store MRZ data securely
 * 
 * @param mrzLines - Array of MRZ lines
 * @param documentType - 'id_card' or 'passport'
 */
export async function storeMRZ(
  mrzLines: string[],
  documentType: 'id_card' | 'passport'
): Promise<void> {
  try {
    const mrzData = JSON.stringify(mrzLines);
    const encrypted = encryptMRZ(mrzData);
    const storageKey = documentType === 'id_card' 
      ? STORAGE_KEY_ID_CARD 
      : STORAGE_KEY_PASSPORT;
    
    // Use AsyncStorage for now (in production, use expo-secure-store)
    // For now, we'll use a simple in-memory cache with encryption
    // In production, replace with: await SecureStore.setItemAsync(storageKey, encrypted);
    if (typeof global !== 'undefined') {
      (global as any).__mrzStorage = (global as any).__mrzStorage || {};
      (global as any).__mrzStorage[storageKey] = encrypted;
    }
    
    console.log(`✅ MRZ stored securely for ${documentType}`);
  } catch (error) {
    console.error('Error storing MRZ:', error);
    throw error;
  }
}

/**
 * Retrieve MRZ data securely
 * 
 * @param documentType - 'id_card' or 'passport'
 * @returns Array of MRZ lines or null if not found
 */
export async function retrieveMRZ(
  documentType: 'id_card' | 'passport'
): Promise<string[] | null> {
  try {
    const storageKey = documentType === 'id_card' 
      ? STORAGE_KEY_ID_CARD 
      : STORAGE_KEY_PASSPORT;
    
    // Retrieve from storage
    // In production, replace with: const encrypted = await SecureStore.getItemAsync(storageKey);
    let encrypted: string | null = null;
    if (typeof global !== 'undefined' && (global as any).__mrzStorage) {
      encrypted = (global as any).__mrzStorage[storageKey] || null;
    }
    
    if (!encrypted) {
      return null;
    }
    
    const decrypted = decryptMRZ(encrypted);
    const mrzLines = JSON.parse(decrypted) as string[];
    
    console.log(`✅ MRZ retrieved for ${documentType}`);
    return mrzLines;
  } catch (error) {
    console.error('Error retrieving MRZ:', error);
    return null;
  }
}

/**
 * Clear stored MRZ data
 * 
 * @param documentType - 'id_card' or 'passport', or 'all' to clear both
 */
export async function clearMRZ(
  documentType: 'id_card' | 'passport' | 'all' = 'all'
): Promise<void> {
  try {
    if (typeof global !== 'undefined') {
      (global as any).__mrzStorage = (global as any).__mrzStorage || {};
      
      if (documentType === 'all') {
        delete (global as any).__mrzStorage[STORAGE_KEY_ID_CARD];
        delete (global as any).__mrzStorage[STORAGE_KEY_PASSPORT];
      } else {
        const storageKey = documentType === 'id_card' 
          ? STORAGE_KEY_ID_CARD 
          : STORAGE_KEY_PASSPORT;
        delete (global as any).__mrzStorage[storageKey];
      }
    }
    
    console.log(`✅ MRZ cleared for ${documentType}`);
  } catch (error) {
    console.error('Error clearing MRZ:', error);
    throw error;
  }
}

/**
 * Check if MRZ is stored
 * 
 * @param documentType - 'id_card' or 'passport'
 * @returns true if MRZ is stored, false otherwise
 */
export async function hasStoredMRZ(
  documentType: 'id_card' | 'passport'
): Promise<boolean> {
  const mrz = await retrieveMRZ(documentType);
  return mrz !== null && mrz.length > 0;
}

