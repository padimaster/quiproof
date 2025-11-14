import { CameraScreen } from '@/components/scan/camera-screen';
import { DocumentTypeSelection } from '@/components/scan/document-type-selection';
import { PhotoConfirmation } from '@/components/scan/photo-confirmation';
import { ScanningScreen } from '@/components/scan/scanning-screen';
import { SuccessScreen } from '@/components/scan/success-screen';
import { DocumentType } from '@/components/scan/types';
import { storePassportData } from '@/utils/passport-storage';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, NativeEventEmitter, NativeModules } from 'react-native';
import { parseMrz } from '../../utils/mrz';
import { hasStoredMRZ, retrieveMRZ, storeMRZ } from '../../utils/mrz-storage';

const { PassportReader } = NativeModules;

interface NFCEvent {
  message?: string;
  phase?: string;
  type?: string;
}

// ID Card MRZ data (TD1 format - 3 lines)
const MRZ_ID_CARD_LINES = [
  'I<ECU0387141860<<<<<1005025570',
  '0107046M3210053ECU<SI<<<<<<<<9',
  'PADILLA<LAGUNA<<ALEX<ROLANDO<<',
];

// Passport MRZ data (TD3 format - 2 lines)
const MRZ_PASSPORT_LINES = [
  'P<ECUPADILLA<LAGUNA<<ALEX<ROLANDO<<<<<<<<<<<',
  'B0064132<9ECU0107046M34042961005025570<<<<14',
];

type ScanStep =
  | 'document_selection'
  | 'camera'
  | 'photo_confirm'
  | 'scanning'
  | 'success';

/**
 * Validate and extract MRZ data using the unified parser
 * Supports both TD1 (ID Card) and TD3 (Passport) formats
 */
const validateAndExtractMRZ = (
  mrzLines: string[],
  documentType: 'id_card' | 'passport',
) => {
  const mrzCode = mrzLines.join('\n');
  const parsed = parseMrz(mrzCode);
  
  if (!parsed) {
    return null;
  }
  
  // Convert YYMMDD to YYYY-MM-DD for display
  const convertDate = (yyMMdd: string): string => {
    if (yyMMdd.length !== 6) return '';
    const yy = yyMMdd.substring(0, 2);
    const mm = yyMMdd.substring(2, 4);
    const dd = yyMMdd.substring(4, 6);
    const year = parseInt(yy) < 50 ? `20${yy}` : `19${yy}`;
    return `${year}-${mm}-${dd}`;
  };
  
  return {
    documentNumber: parsed.documentNumber,
    dateOfBirth: convertDate(parsed.dateOfBirth),
    dateOfExpiry: convertDate(parsed.expiryDate),
    dateOfBirthMRZ: parsed.dateOfBirth, // Keep YYMMDD format for BAC
    dateOfExpiryMRZ: parsed.expiryDate, // Keep YYMMDD format for BAC
    documentType: parsed.documentType,
    countryCode: parsed.countryCode,
    nationality: parsed.nationality,
    fullName:
      parsed.surname && parsed.givenNames
      ? `${parsed.surname} ${parsed.givenNames}`.trim()
      : undefined,
  };
};

const PassportReaderScreen = () => {
  const [scanStep, setScanStep] = useState<ScanStep>('document_selection');
  const [documentType, setDocumentType] = useState<DocumentType>('passport');
  const [mrzPhoto, setMrzPhoto] = useState<string | null>(null);

  const [isNFCSupported, setIsNFCSupported] = useState<boolean>(false);
  const [isNFCEnabled, setIsNFCEnabled] = useState<boolean>(false);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [scanProgress, setScanProgress] = useState<string>('');
  
  const documentTypeRef = useRef<DocumentType>(documentType);
  
  useEffect(() => {
    documentTypeRef.current = documentType;
  }, [documentType]);
  
  const [mrzData, setMrzData] = useState<{
    documentNumber: string;
    dateOfBirth: string;
    dateOfExpiry: string;
    dateOfBirthMRZ: string;
    dateOfExpiryMRZ: string;
  } | null>(null);

  const [passportData, setPassportData] = useState<any>(null);

  const checkNFCStatus = useCallback(async () => {
    try {
      const supported = await PassportReader.isNFCSupported();
      setIsNFCSupported(supported);

      if (supported) {
        const enabled = await PassportReader.isNFCEnabled();
        setIsNFCEnabled(enabled);

        if (!enabled) {
          Alert.alert(
            'NFC Disabled',
            'Please enable NFC in your device settings to use this feature.',
            [{ text: 'OK' }],
          );
        }
      } else {
        Alert.alert('NFC Not Supported', 'Your device does not support NFC.', [
          { text: 'OK' },
        ]);
      }
    } catch (error) {
      console.error('Error checking NFC status:', error);
    }
  }, []);

  const setupNFCListeners = useCallback(() => {
    if (!PassportReader) {
      return () => {};
    }
    
    const eventEmitter = new NativeEventEmitter(PassportReader);
    const subscriptions: any[] = [];

    // Read Progress
    subscriptions.push(
      eventEmitter.addListener('onReadProgress', (event: NFCEvent) => {
        const message = event.message || '';
        if (message) {
          setScanProgress(message);
        }
      }),
    );

    // Read Complete
    subscriptions.push(
      eventEmitter.addListener('onReadComplete', () => {
        setIsScanning(false);
      }),
    );

    // Error
    subscriptions.push(
      eventEmitter.addListener('onError', (event: NFCEvent) => {
        setIsScanning(false);
        setScanProgress('');
        Alert.alert(
          'Scan Error',
          event.message ||
            `An error occurred while reading the ${
              documentTypeRef.current === 'id_card' ? 'ID card' : 'passport'
            }.`,
          [
            {
              text: 'OK',
              onPress: () => setScanStep('photo_confirm'),
            },
          ],
        );
      }),
    );

    return () => {
      subscriptions.forEach((subscription) => {
        try {
          subscription.remove();
        } catch (error) {
          console.warn('Error removing listener:', error);
        }
      });
    };
  }, []);

  // Load MRZ data for the selected document type
  const loadMRZData = useCallback(
    async (type: 'id_card' | 'passport') => {
    try {
      const storedLines = await retrieveMRZ(type);
        const mrzLines =
          storedLines ||
          (type === 'id_card' ? MRZ_ID_CARD_LINES : MRZ_PASSPORT_LINES);
      
      const extracted = validateAndExtractMRZ(mrzLines, type);
      if (extracted) {
        setMrzData({
          documentNumber: extracted.documentNumber,
          dateOfBirth: extracted.dateOfBirth,
          dateOfExpiry: extracted.dateOfExpiry,
          dateOfBirthMRZ: extracted.dateOfBirthMRZ,
          dateOfExpiryMRZ: extracted.dateOfExpiryMRZ,
        });
      }
    } catch (error) {
      console.error(`Error loading ${type} MRZ:`, error);
    }
    },
    [],
  );
  
  // Initialize MRZ data and store securely
  useEffect(() => {
    const initializeMRZ = async () => {
      try {
        const hasStoredIdCard = await hasStoredMRZ('id_card');
        const hasStoredPassport = await hasStoredMRZ('passport');
        
        if (!hasStoredIdCard) {
          await storeMRZ(MRZ_ID_CARD_LINES, 'id_card');
        }
        if (!hasStoredPassport) {
          await storeMRZ(MRZ_PASSPORT_LINES, 'passport');
        }
        
        if (scanStep !== 'document_selection') {
        await loadMRZData(documentType);
        }
      } catch (error) {
        console.error('Error initializing MRZ:', error);
      }
    };
    
    initializeMRZ();
  }, [documentType, scanStep, loadMRZData]);

  // Initialize NFC only after MRZ photo is confirmed
  useEffect(() => {
    if (scanStep === 'scanning' && mrzPhoto) {
      checkNFCStatus();
      const cleanup = setupNFCListeners();
      return cleanup;
    }
  }, [scanStep, mrzPhoto, checkNFCStatus, setupNFCListeners]);

  const handleDocumentTypeSelect = (type: DocumentType) => {
    setDocumentType(type);
    setScanStep('camera');
    loadMRZData(type);
  };

  const handlePhotoTaken = (uri: string) => {
    setMrzPhoto(uri);
    setScanStep('photo_confirm');
    loadMRZData(documentType);
  };

  const handlePhotoConfirm = () => {
    setScanStep('scanning');
  };

  const handlePhotoRetake = () => {
    setMrzPhoto(null);
    setScanStep('camera');
  };

  const startNFCScan = async () => {
    if (!mrzData) {
      Alert.alert(
        'Error',
        'MRZ data not loaded. Please wait for initialization.',
      );
      return;
    }

    try {
      setIsScanning(true);
      setScanProgress('Initializing scan...');

      await PassportReader.startNFCReader();

      // Start full passport read
      const result = await PassportReader.readFullPassport(
        mrzData.documentNumber,
        mrzData.dateOfBirth,
        mrzData.dateOfExpiry,
      );

      setPassportData(result);
      setIsScanning(false);
      setScanProgress('');
      
      // Store passport data for proof generation
      try {
        await storePassportData(result, documentType);
      } catch (error) {
        console.error('Error storing passport data:', error);
      }
      
      setScanStep('success');
    } catch (error: any) {
      console.error('Error reading passport:', error);
      setIsScanning(false);
      setScanProgress('');
      Alert.alert(
        'Scan Error',
        error.message ||
          `Failed to read ${
            documentType === 'id_card' ? 'ID card' : 'passport'
          } data`,
        [{ text: 'OK' }],
      );
    }
  };

  const resetScan = () => {
    setScanStep('document_selection');
    setMrzPhoto(null);
    setPassportData(null);
    setScanProgress('');
    setIsScanning(false);
  };

  // Document Type Selection
  if (scanStep === 'document_selection') {
    return <DocumentTypeSelection onSelect={handleDocumentTypeSelect} />;
  }

  // Camera View
  if (scanStep === 'camera') {
    return <CameraScreen onPhotoTaken={handlePhotoTaken} />;
  }

  // Photo Confirmation View
  if (scanStep === 'photo_confirm' && mrzPhoto) {
      return (
      <PhotoConfirmation
        photoUri={mrzPhoto}
        onConfirm={handlePhotoConfirm}
        onRetake={handlePhotoRetake}
      />
    );
  }

  // Scanning View
  if (scanStep === 'scanning') {
      return (
      <ScanningScreen
        documentType={documentType}
        isScanning={isScanning}
        progress={scanProgress}
        onStartScan={startNFCScan}
        canStartScan={isNFCSupported && isNFCEnabled && !!mrzData}
      />
    );
  }

  // Success View
  if (scanStep === 'success' && passportData) {
    return (
      <SuccessScreen
        documentType={documentType}
        passportData={passportData}
        onReset={resetScan}
      />
    );
  }

  return null;
};

export default PassportReaderScreen;
