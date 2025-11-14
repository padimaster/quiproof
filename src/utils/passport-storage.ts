const PASSPORT_DATA_KEY = 'passport_data';

export interface StoredPassportData {
  passportData: any;
  documentType: 'passport' | 'id_card';
  scannedAt: string;
}

export async function storePassportData(
  passportData: any,
  documentType: 'passport' | 'id_card',
): Promise<void> {
  try {
    const data: StoredPassportData = {
      passportData,
      documentType,
      scannedAt: new Date().toISOString(),
    };
    
    // Use in-memory storage (same approach as MRZ storage)
    // In production, consider using expo-secure-store for secure storage
    if (typeof global !== 'undefined') {
      (global as any).__passportStorage = (global as any).__passportStorage || {};
      (global as any).__passportStorage[PASSPORT_DATA_KEY] = JSON.stringify(data);
    }
    
    console.log('✅ Passport data stored');
  } catch (error) {
    console.error('Error storing passport data:', error);
    throw error;
  }
}

export async function retrievePassportData(): Promise<StoredPassportData | null> {
  try {
    let dataString: string | null = null;
    if (typeof global !== 'undefined' && (global as any).__passportStorage) {
      dataString = (global as any).__passportStorage[PASSPORT_DATA_KEY] || null;
    }
    
    if (!dataString) {
      return null;
    }
    
    return JSON.parse(dataString) as StoredPassportData;
  } catch (error) {
    console.error('Error retrieving passport data:', error);
    return null;
  }
}

export async function clearPassportData(): Promise<void> {
  try {
    if (typeof global !== 'undefined') {
      (global as any).__passportStorage = (global as any).__passportStorage || {};
      delete (global as any).__passportStorage[PASSPORT_DATA_KEY];
    }
    console.log('✅ Passport data cleared');
  } catch (error) {
    console.error('Error clearing passport data:', error);
  }
}

