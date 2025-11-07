import { performBacMutualAuthentication } from '@/utils/bac';
import { parseDG1, parseDG2, parseEFCOM, readBinaryFile } from '@/utils/data-groups';
import { generateBacKeys, parseMrz, type BacKeys, type MrzData } from '@/utils/mrz';
import { SecureMessagingSession, initializeSSC } from '@/utils/secure-messaging';
import { Buffer } from '@craftzdog/react-native-buffer';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import NfcManager, { NfcTech, type TagEvent } from 'react-native-nfc-manager';

// Test MRZ code - will be improved later
// Document number: 038714186 (9 digits)
const MRZ_TEST_CODE = 
`I<ECU0387141860<<<<<1005025570
0107046M3210053ECU<SI<<<<<<<<9
PADILLA<LAGUNA<<ALEX<ROLANDO<<`;

type NfcStatus =
  | 'idle'
  | 'initializing'
  | 'unsupported'
  | 'disabled'
  | 'scanning'
  | 'authenticating'
  | 'success'
  | 'error'
  | 'cancelled';

type Step = 'step1' | 'step2';

export default function NfcScreen() {
  const [currentStep, setCurrentStep] = useState<Step>('step1');
  const [status, setStatus] = useState<NfcStatus>('initializing');
  const [lastTag, setLastTag] = useState<TagEvent | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [mrzData, setMrzData] = useState<MrzData | null>(null);
  const [bacKeys, setBacKeys] = useState<BacKeys | null>(null);
  const [mrzProcessing, setMrzProcessing] = useState<'idle' | 'parsing' | 'success' | 'error'>('idle');
  const [availableDataGroups, setAvailableDataGroups] = useState<number[]>([]);
  const [biometricImage, setBiometricImage] = useState<string | null>(null);

  // Step 1: Parse MRZ and generate BAC keys
  const processMrz = useCallback(() => {
    setMrzProcessing('parsing');
    setErrorMessage(null);

    try {
      const parsed = parseMrz(MRZ_TEST_CODE);
      
      if (!parsed) {
        setMrzProcessing('error');
        setErrorMessage('Failed to parse MRZ code. Please check the format.');
        return;
      }

      setMrzData(parsed);
      
      // Generate BAC keys (now synchronous with react-native-quick-crypto)
      const keys = generateBacKeys(parsed);
      
      if (keys) {
        setBacKeys(keys);
        setMrzProcessing('success');
      } else {
        setMrzProcessing('error');
        setErrorMessage('Failed to generate BAC keys. Crypto library error.');
      }
    } catch (error) {
      console.warn('MRZ processing error', error);
      setMrzProcessing('error');
      setErrorMessage('Error processing MRZ code.');
    }
  }, []);

  // Process MRZ on mount
  useEffect(() => {
    processMrz();
  }, [processMrz]);

  useEffect(() => {
    let mounted = true;

    async function initNfc() {
      try {
        const supported = await NfcManager.isSupported();

        if (!mounted) {
          return;
        }

        if (!supported) {
          setStatus('unsupported');
          return;
        }

        await NfcManager.start();

        if (!mounted) {
          return;
        }

        const enabled = await NfcManager.isEnabled();
        if (!mounted) {
          return;
        }

        setStatus(enabled ? 'idle' : 'disabled');
      } catch (error) {
        console.warn('Failed to initialise NFC', error);
        if (mounted) {
          setStatus('error');
          setErrorMessage('Could not initialise NFC.');
        }
      }
    }

    initNfc();

    return () => {
      mounted = false;
      NfcManager.cancelTechnologyRequest().catch(() => undefined);
    };
  }, []);

  /**
   * Step 2: Unlock chip using BAC authentication
   * Establishes secure NFC session with the ID card chip
   */
  const authenticateWithChip = useCallback(async () => {
    if (status === 'unsupported' || status === 'disabled' || status === 'initializing') {
      return;
    }

    if (!mrzData || !bacKeys) {
      setStatus('error');
      setErrorMessage('MRZ data or BAC keys not available. Please complete Step 1 first.');
      return;
    }

    setStatus('scanning');
    setErrorMessage(null);

    try {
      // Request ISO-DEP technology for ePassport/eID communication
      await NfcManager.requestTechnology(NfcTech.IsoDep, {
        alertMessage: Platform.OS === 'ios' 
          ? 'Hold your ID card near the back of your device' 
          : undefined,
      });

      const tag = await NfcManager.getTag();
      setLastTag(tag);

      if (!tag) {
        throw new Error('No tag detected');
      }

      // Step 2.1: Establish communication with chip
      setStatus('authenticating');
      
      /**
       * 1. SELECTING THE EPASSPORT/EID APPLICATION
       * 
       * What is Application Selection?
       * - ePassport/eID chips can contain multiple applications (like apps on a phone)
       * - Each application has a unique AID (Application Identifier)
       * - We must SELECT the correct application before we can communicate with it
       * 
       * ePassport/eID AID (Application Identifier):
       * - Standard AID: A0 00 00 02 47 10 01 (7 bytes)
       *   This is the ICAO 9303 standard AID for Machine Readable Travel Documents (MRTD)
       * 
       * SELECT Command Structure (ISO 7816-4):
       * - CLA (Class): 0x00 (standard command)
       * - INS (Instruction): 0xA4 (SELECT command)
       * - P1 (Parameter 1): 0x04 (select by AID)
       * - P2 (Parameter 2): 0x0C (first or only occurrence)
       * - Lc (Length): 0x07 (AID length = 7 bytes)
       * - Data: AID bytes (A0 00 00 02 47 10 01)
       * - Le (Expected length): 0x00 (no response data expected)
       * 
       * Response:
       * - Success: 0x90 0x00 (SW1=0x90, SW2=0x00 means OK)
       * - Failure: Other status words (e.g., 0x6A 0x82 = application not found)
       */
      
      // ePassport/eID AID per ICAO 9303
      const ePassportAid = [0xa0, 0x00, 0x00, 0x02, 0x47, 0x10, 0x01];
      
      // SELECT command APDU
      // Format: [CLA, INS, P1, P2, Lc, AID..., Le]
      const selectCommand = [
        0x00, // CLA: standard command
        0xa4, // INS: SELECT
        0x04, // P1: select by AID
        0x0c, // P2: first occurrence
        0x07, // Lc: AID length (7 bytes)
        ...ePassportAid, // AID data
        0x00, // Le: no response data expected
      ];
      
      // Send SELECT command using IsoDep transceive
      // After requesting IsoDep technology, use NfcManager.isoDepHandler.transceive()
      // This is the correct API per react-native-nfc-manager TypeScript definitions
      
      // SELECT command as number array (transceive expects number[])
      const selectResponse = await NfcManager.isoDepHandler.transceive(selectCommand);
      
      if (!selectResponse || selectResponse.length < 2) {
        throw new Error('Invalid response from SELECT command');
      }
      
      // Check response status (last 2 bytes are status words)
      const sw1 = selectResponse[selectResponse.length - 2];
      const sw2 = selectResponse[selectResponse.length - 1];
      
      if (sw1 !== 0x90 || sw2 !== 0x00) {
        const errorCode = `${sw1.toString(16).padStart(2, '0')} ${sw2.toString(16).padStart(2, '0')}`;
        throw new Error(`Application selection failed: ${errorCode}`);
      }
      
      console.log('✅ ePassport/eID application selected successfully');
      
      /**
       * 2. PERFORMING BAC MUTUAL AUTHENTICATION
       * 
       * Now that the application is selected, we perform BAC mutual authentication:
       * 
       * Protocol Steps:
       * 1. GET CHALLENGE - Get random challenge from chip (RND.ICC)
       * 2. Generate our random challenge (RND.IFD)
       * 3. Compute session keys (KS_ENC, KS_MAC) from BAC keys
       * 4. Encrypt and MAC the challenges using 3DES
       * 5. Send MUTUAL AUTHENTICATE command with encrypted data
       * 6. Verify chip's response
       * 7. Establish secure channel for subsequent commands
       */
      
      if (!bacKeys) {
        throw new Error('BAC keys not available. Cannot perform mutual authentication.');
      }
      
      // Helper function to send APDU commands
      const sendCommand = async (command: number[]): Promise<number[]> => {
        return await NfcManager.isoDepHandler.transceive(command);
      };
      
      // Perform BAC mutual authentication
      console.log('🔐 Starting BAC mutual authentication...');
      const sessionKeys = await performBacMutualAuthentication(bacKeys, sendCommand);
      
      if (!sessionKeys) {
        throw new Error('BAC mutual authentication failed');
      }
      
      console.log('✅ BAC mutual authentication successful!');
      console.log('✅ Secure channel established');
      console.log('Session keys ready for encrypted communication');
      
      // Initialize Secure Messaging Session
      console.log('\n📡 Initializing Secure Messaging...');
      const ssc = initializeSSC(sessionKeys.rndIC, sessionKeys.rndIFD);
      const smSession = new SecureMessagingSession(
        sessionKeys.ksEnc,
        sessionKeys.ksMac,
        ssc
      );
      
      // Read EF.COM to discover available data groups
      console.log('\n📋 Reading EF.COM...');
      const efcomData = await readBinaryFile(smSession, '011E');
      const dataGroups = parseEFCOM(efcomData);
      setAvailableDataGroups(dataGroups);
      console.log('Available data groups:', dataGroups);
      
      // Read DG1 (MRZ data) if available
      if (dataGroups.includes(1)) {
        console.log('\n📝 Reading DG1 (MRZ)...');
        const dg1Data = await readBinaryFile(smSession, '0101');
        const mrzFromChip = parseDG1(dg1Data);
        if (mrzFromChip) {
          console.log('MRZ from chip:', mrzFromChip);
        }
      }
      
      // Read DG2 (facial biometric) if available
      if (dataGroups.includes(2)) {
        console.log('\n👤 Reading DG2 (facial biometric)...');
        const dg2Data = await readBinaryFile(smSession, '0102');
        const imageData = parseDG2(dg2Data);
        
        if (imageData) {
          // Convert Uint8Array to base64 for display
          const base64Image = Buffer.from(imageData).toString('base64');
          // Note: JPEG2000 may need special handling for display in React Native
          // For now, store as data URL (browsers support JPEG2000 via data URLs)
          setBiometricImage(`data:image/jp2;base64,${base64Image}`);
          console.log('✅ Biometric image extracted');
        }
      }
      
      setStatus('success');
      
    } catch (error: unknown) {
      console.warn('NFC authentication error', error);
      const message =
        typeof error === 'object' && error !== null && 'message' in error
          ? String((error as { message?: string }).message)
          : undefined;

      if (message?.toLowerCase().includes('cancel')) {
        setStatus('cancelled');
      } else {
        setStatus('error');
        setErrorMessage(
          message || 'Unable to authenticate with the chip. Make sure the ID card is close to your device.'
        );
      }
    } finally {
      NfcManager.cancelTechnologyRequest().catch(() => undefined);
    }
  }, [status, mrzData, bacKeys]);

  const step1StatusLabel = useMemo(() => {
    switch (mrzProcessing) {
      case 'parsing':
        return 'Processing MRZ code…';
      case 'success':
        return 'MRZ code processed successfully!';
      case 'error':
        return errorMessage ?? 'Failed to process MRZ code.';
      default:
        return 'Ready to process MRZ code.';
    }
  }, [mrzProcessing, errorMessage]);

  const step2StatusLabel = useMemo(() => {
    switch (status) {
      case 'initializing':
        return 'Preparing NFC reader…';
      case 'unsupported':
        return 'NFC is not supported on this device.';
      case 'disabled':
        return 'NFC is disabled. Enable it in system settings to scan tags.';
      case 'scanning':
        return 'Hold your ID card near the back of your device.';
      case 'authenticating':
        return 'Authenticating with chip using BAC keys…';
      case 'success':
        return 'Chip unlocked! Secure session established.';
      case 'cancelled':
        return 'Authentication cancelled.';
      case 'error':
        return errorMessage ?? 'Something went wrong.';
      default:
        return 'Tap the button to unlock the chip with BAC authentication.';
    }
  }, [errorMessage, status]);

  const canProceedToStep2 = mrzData && mrzProcessing === 'success';
  const isStep2ButtonDisabled = 
    status === 'initializing' || 
    status === 'unsupported' || 
    status === 'disabled' || 
    status === 'scanning' || 
    status === 'authenticating' ||
    !mrzData;

  const handleProceedToStep2 = useCallback(() => {
    if (canProceedToStep2) {
      setCurrentStep('step2');
    }
  }, [canProceedToStep2]);

  return (
    <View style={styles.wrapper}>
      {/* Step 1: MRZ Processing */}
      {currentStep === 'step1' && (
        <>
          <Text style={styles.title}>Step 1: MRZ Capture (OCR)</Text>
          <Text style={styles.subtitle}>Extract BAC key data from ID card MRZ zone</Text>
          <Text style={styles.status}>{step1StatusLabel}</Text>

          <View style={styles.mrzCodeContainer}>
            <Text style={styles.mrzCodeLabel}>MRZ Code:</Text>
            <Text style={styles.mrzCodeValue}>{MRZ_TEST_CODE}</Text>
          </View>

          {mrzProcessing === 'parsing' && (
            <View style={styles.processingContainer}>
              <Text style={styles.processingText}>Parsing MRZ code…</Text>
            </View>
          )}

          {mrzData && (
            <View style={styles.mrzContainer}>
              <Text style={styles.mrzLabel}>Extracted Data:</Text>
              
              {/* Personal Information */}
              {(mrzData.surname || mrzData.givenNames) && (
                <>
                  <Text style={styles.mrzSectionTitle}>Personal Information</Text>
                  {mrzData.surname && (
                    <Text style={styles.mrzValue}>Surname: {mrzData.surname}</Text>
                  )}
                  {mrzData.givenNames && (
                    <Text style={styles.mrzValue}>Given Names: {mrzData.givenNames}</Text>
                  )}
                </>
              )}

              {/* Document Information */}
              <Text style={styles.mrzSectionTitle}>Document Information</Text>
              {mrzData.documentType && (
                <Text style={styles.mrzValue}>Type: {mrzData.documentType}</Text>
              )}
              <Text style={styles.mrzValue}>Document Number: {mrzData.documentNumber}</Text>
              {mrzData.countryCode && (
                <Text style={styles.mrzValue}>Country: {mrzData.countryCode}</Text>
              )}
              {mrzData.nationality && (
                <Text style={styles.mrzValue}>Nationality: {mrzData.nationality}</Text>
              )}

              {/* Dates */}
              <Text style={styles.mrzSectionTitle}>Dates</Text>
              <Text style={styles.mrzValue}>Date of Birth: {mrzData.dateOfBirth} (YYMMDD)</Text>
              <Text style={styles.mrzValue}>Expiry Date: {mrzData.expiryDate} (YYMMDD)</Text>

              {/* Additional Information */}
              {(mrzData.sex || mrzData.optionalData) && (
                <>
                  <Text style={styles.mrzSectionTitle}>Additional Information</Text>
                  {mrzData.sex && (
                    <Text style={styles.mrzValue}>Sex: {mrzData.sex}</Text>
                  )}
                  {mrzData.optionalData && (
                    <Text style={styles.mrzValue}>Optional Data: {mrzData.optionalData}</Text>
                  )}
                </>
              )}
            </View>
          )}

          {!bacKeys && mrzData && (
            <View style={styles.warningContainer}>
              <Text style={styles.warningText}>
                ⚠️ BAC key generation requires crypto library (expo-crypto)
              </Text>
            </View>
          )}

          {mrzProcessing === 'error' && (
            <TouchableOpacity
              accessibilityRole="button"
              onPress={processMrz}
              style={styles.button}
            >
              <Text style={styles.buttonText}>Retry Processing</Text>
            </TouchableOpacity>
          )}

          {canProceedToStep2 && (
            <TouchableOpacity
              accessibilityRole="button"
              onPress={handleProceedToStep2}
              style={styles.button}
            >
              <Text style={styles.buttonText}>Proceed to Step 2: Chip Unlock</Text>
            </TouchableOpacity>
          )}
        </>
      )}

      {/* Step 2: NFC Chip Authentication */}
      {currentStep === 'step2' && (
        <>
          <View style={styles.stepHeader}>
            <TouchableOpacity onPress={() => setCurrentStep('step1')} style={styles.backButton}>
              <Text style={styles.backButtonText}>← Back to Step 1</Text>
            </TouchableOpacity>
            <Text style={styles.title}>Step 2: Chip Unlock (NFC)</Text>
            <Text style={styles.subtitle}>Use MRZ data to authenticate with ID card chip</Text>
          </View>

          <Text style={styles.status}>{step2StatusLabel}</Text>

          {mrzData && (
            <View style={styles.mrzContainer}>
              <Text style={styles.mrzLabel}>MRZ Data (from Step 1):</Text>
              
              {/* Personal Information */}
              {(mrzData.surname || mrzData.givenNames) && (
                <>
                  <Text style={styles.mrzSectionTitle}>Personal Information</Text>
                  {mrzData.surname && (
                    <Text style={styles.mrzValue}>Surname: {mrzData.surname}</Text>
                  )}
                  {mrzData.givenNames && (
                    <Text style={styles.mrzValue}>Given Names: {mrzData.givenNames}</Text>
                  )}
                </>
              )}

              {/* BAC Key Data */}
              <Text style={styles.mrzSectionTitle}>BAC Key Data</Text>
              <Text style={styles.mrzValue}>Document Number: {mrzData.documentNumber}</Text>
              <Text style={styles.mrzValue}>Date of Birth: {mrzData.dateOfBirth} (YYMMDD)</Text>
              <Text style={styles.mrzValue}>Expiry Date: {mrzData.expiryDate} (YYMMDD)</Text>

              {/* Document Information */}
              {(mrzData.documentType || mrzData.countryCode || mrzData.nationality) && (
                <>
                  <Text style={styles.mrzSectionTitle}>Document Information</Text>
                  {mrzData.documentType && (
                    <Text style={styles.mrzValue}>Type: {mrzData.documentType}</Text>
                  )}
                  {mrzData.countryCode && (
                    <Text style={styles.mrzValue}>Country: {mrzData.countryCode}</Text>
                  )}
                  {mrzData.nationality && (
                    <Text style={styles.mrzValue}>Nationality: {mrzData.nationality}</Text>
                  )}
                </>
              )}
            </View>
          )}

          {!bacKeys && mrzData && (
            <View style={styles.warningContainer}>
              <Text style={styles.warningText}>
                ⚠️ BAC key generation requires crypto library (expo-crypto)
              </Text>
            </View>
          )}

          {/* Display biometric data if available */}
          {biometricImage && (
            <View style={styles.biometricContainer}>
              <Text style={styles.biometricTitle}>📸 Biometric Data</Text>
              <Image 
                source={{ uri: biometricImage }}
                style={styles.biometricImage}
                resizeMode="contain"
              />
              <Text style={styles.biometricNote}>
                Facial biometric image from DG2
              </Text>
            </View>
          )}

          {/* Display available data groups */}
          {availableDataGroups.length > 0 && (
            <View style={styles.dataGroupsContainer}>
              <Text style={styles.dataGroupsTitle}>📋 Available Data Groups:</Text>
              <Text style={styles.dataGroupsValue}>
                {availableDataGroups.map(dg => `DG${dg}`).join(', ')}
              </Text>
            </View>
          )}

      <TouchableOpacity
        accessibilityRole="button"
            disabled={isStep2ButtonDisabled}
            onPress={authenticateWithChip}
            style={[styles.button, isStep2ButtonDisabled && styles.buttonDisabled]}
          >
            <Text style={styles.buttonText}>
              {status === 'scanning' 
                ? 'Scanning…' 
                : status === 'authenticating'
                ? 'Authenticating…'
                : 'Unlock Chip with BAC'}
            </Text>
      </TouchableOpacity>

          {lastTag && (
        <View style={styles.tagContainer}>
              <Text style={styles.tagLabel}>Chip ID</Text>
              <Text style={styles.tagValue}>{lastTag?.id ?? 'Unknown chip'}</Text>
        </View>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    flex: 1,
    justifyContent: 'flex-start',
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#ffffff',
  },
  stepHeader: {
    width: '100%',
    alignItems: 'center',
    marginBottom: 16,
  },
  backButton: {
    alignSelf: 'flex-start',
    marginBottom: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  backButtonText: {
    fontSize: 14,
    color: '#2563eb',
    fontWeight: '500',
  },
  title: {
    fontSize: 24,
    fontWeight: '600',
    color: '#111827',
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    color: '#6b7280',
    textAlign: 'center',
    marginBottom: 16,
  },
  status: {
    fontSize: 16,
    color: '#374151',
    textAlign: 'center',
    marginBottom: 24,
  },
  mrzCodeContainer: {
    marginBottom: 16,
    padding: 16,
    borderRadius: 12,
    backgroundColor: '#f3f4f6',
    width: '100%',
    borderWidth: 1,
    borderColor: '#d1d5db',
  },
  mrzCodeLabel: {
    fontSize: 12,
    color: '#6b7280',
    marginBottom: 8,
    fontWeight: '600',
  },
  mrzCodeValue: {
    fontSize: 12,
    color: '#111827',
    fontFamily: Platform.select({ ios: 'Courier', android: 'monospace', default: 'monospace' }),
    lineHeight: 18,
  },
  processingContainer: {
    marginBottom: 16,
    padding: 12,
    borderRadius: 8,
    backgroundColor: '#dbeafe',
    width: '100%',
  },
  processingText: {
    fontSize: 14,
    color: '#1e40af',
    textAlign: 'center',
  },
  mrzContainer: {
    marginBottom: 16,
    padding: 16,
    borderRadius: 12,
    backgroundColor: '#f9fafb',
    width: '100%',
    borderWidth: 1,
    borderColor: '#e5e7eb',
  },
  mrzLabel: {
    fontSize: 12,
    color: '#6b7280',
    marginBottom: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  mrzSectionTitle: {
    fontSize: 11,
    color: '#9ca3af',
    marginTop: 12,
    marginBottom: 6,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  mrzValue: {
    fontSize: 14,
    color: '#111827',
    fontFamily: Platform.select({ ios: 'Courier', android: 'monospace', default: 'monospace' }),
    marginBottom: 4,
  },
  warningContainer: {
    marginBottom: 16,
    padding: 12,
    borderRadius: 8,
    backgroundColor: '#fef3c7',
    width: '100%',
    borderWidth: 1,
    borderColor: '#fde68a',
  },
  warningText: {
    fontSize: 12,
    color: '#92400e',
    textAlign: 'center',
  },
  biometricContainer: {
    marginBottom: 16,
    padding: 16,
    borderRadius: 12,
    backgroundColor: '#f9fafb',
    width: '100%',
    borderWidth: 1,
    borderColor: '#e5e7eb',
    alignItems: 'center',
  },
  biometricTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 12,
  },
  biometricImage: {
    width: 200,
    height: 250,
    borderRadius: 8,
    marginBottom: 8,
    backgroundColor: '#e5e7eb',
  },
  biometricNote: {
    fontSize: 12,
    color: '#6b7280',
    fontStyle: 'italic',
  },
  dataGroupsContainer: {
    marginBottom: 16,
    padding: 12,
    borderRadius: 8,
    backgroundColor: '#eff6ff',
    width: '100%',
    borderWidth: 1,
    borderColor: '#dbeafe',
  },
  dataGroupsTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1e40af',
    marginBottom: 4,
  },
  dataGroupsValue: {
    fontSize: 12,
    color: '#1e3a8a',
    fontFamily: Platform.select({ ios: 'Courier', android: 'monospace', default: 'monospace' }),
  },
  button: {
    paddingVertical: 16,
    paddingHorizontal: 40,
    borderRadius: 12,
    backgroundColor: '#2563eb',
  },
  buttonDisabled: {
    backgroundColor: '#93c5fd',
  },
  buttonText: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '600',
  },
  tagContainer: {
    marginTop: 32,
    alignItems: 'center',
    padding: 16,
    borderRadius: 12,
    backgroundColor: '#f3f4f6',
    width: '100%',
  },
  tagLabel: {
    fontSize: 14,
    color: '#6b7280',
    marginBottom: 8,
  },
  tagValue: {
    fontSize: 16,
    color: '#111827',
    fontFamily: Platform.select({ ios: 'Courier', android: 'monospace', default: 'monospace' }),
    textAlign: 'center',
  },
});
