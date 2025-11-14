import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  NativeEventEmitter,
  NativeModules,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from "react-native";
import { parseMrz } from "../../utils/mrz";
import { hasStoredMRZ, retrieveMRZ, storeMRZ } from "../../utils/mrz-storage";

const { PassportReader } = NativeModules;

// Debug: Log module availability
console.log("========================================");
console.log("PassportReader Module Check:");
console.log("PassportReader:", PassportReader);
console.log("Is null?", PassportReader === null);
console.log("Is undefined?", PassportReader === undefined);
console.log("Available methods:", PassportReader ? Object.keys(PassportReader) : "N/A");
console.log("========================================");

interface NFCEvent {
  tagId?: string;
  techList?: string[];
  message?: string;
  type?: string;
  responseHex?: string;
  statusWord?: string;
  statusMessage?: string;
  responseLength?: number;
  success?: boolean;
  phase?: string;
  timeout?: number;
  maxTransceiveLength?: number;
  extendedLengthSupported?: boolean;
  bytes?: number[];
  hexDump?: string[];
  sw1?: number;
  sw2?: number;
}

// ID Card MRZ data (TD1 format - 3 lines)
const MRZ_ID_CARD_LINES = [
  "I<ECU0387141860<<<<<1005025570",
  "0107046M3210053ECU<SI<<<<<<<<9",
  "PADILLA<LAGUNA<<ALEX<ROLANDO<<"
];

// Passport MRZ data (TD3 format - 2 lines)
const MRZ_PASSPORT_LINES = [
  "P<ECUPADILLA<LAGUNA<<ALEX<ROLANDO<<<<<<<<<<<",
  "B0064132<9ECU0107046M34042961005025570<<<<14"
];

/**
 * Validate and extract MRZ data using the unified parser
 * Supports both TD1 (ID Card) and TD3 (Passport) formats
 */
const validateAndExtractMRZ = (mrzLines: string[], documentType: 'id_card' | 'passport') => {
  const mrzCode = mrzLines.join('\n');
  console.log(`🔍 Parsing ${documentType} MRZ:`, mrzLines);
  const parsed = parseMrz(mrzCode);
  
  if (!parsed) {
    console.error(`❌ Failed to parse ${documentType} MRZ`);
    console.error('MRZ Lines:', mrzLines);
    console.error('MRZ Code:', mrzCode);
    return null;
  }
  
  console.log(`✅ Successfully parsed ${documentType} MRZ:`, {
    documentNumber: parsed.documentNumber,
    dateOfBirth: parsed.dateOfBirth,
    expiryDate: parsed.expiryDate,
  });
  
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
    fullName: parsed.surname && parsed.givenNames 
      ? `${parsed.surname} ${parsed.givenNames}`.trim()
      : undefined,
  };
};

const PassportReaderScreen = () => {
  const [isNFCSupported, setIsNFCSupported] = useState<boolean>(false);
  const [isNFCEnabled, setIsNFCEnabled] = useState<boolean>(false);
  const [isReading, setIsReading] = useState<boolean>(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [rawData, setRawData] = useState<NFCEvent | null>(null);
  
  // Full reading state
  const [isReadingFull, setIsReadingFull] = useState<boolean>(false);
  const [passportData, setPassportData] = useState<any>(null);
  const [readProgress, setReadProgress] = useState<string>("");
  
  // Document type and MRZ data state
  const [documentType, setDocumentType] = useState<'id_card' | 'passport'>('passport');
  const documentTypeRef = useRef<'id_card' | 'passport'>(documentType);
  
  // Keep ref in sync with state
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

  // Add log helper
  const addLog = useCallback((message: string) => {
    const timestamp = new Date().toLocaleTimeString();
    setLogs((prev) => [`[${timestamp}] ${message}`, ...prev]);
    console.log(message);
  }, []);

  const checkNFCStatus = useCallback(async () => {
    try {
      const supported = await PassportReader.isNFCSupported();
      setIsNFCSupported(supported);
      addLog(`NFC Supported: ${supported}`);

      if (supported) {
        const enabled = await PassportReader.isNFCEnabled();
        setIsNFCEnabled(enabled);
        addLog(`NFC Enabled: ${enabled}`);

        if (!enabled) {
          Alert.alert(
            "NFC Disabled",
            "Please enable NFC in your device settings to use this feature.",
            [{ text: "OK" }]
          );
        }
      } else {
        Alert.alert("NFC Not Supported", "Your device does not support NFC.", [
          { text: "OK" },
        ]);
      }
    } catch (error) {
      console.error("Error checking NFC status:", error);
      addLog(`Error: ${error}`);
    }
  }, [addLog]);

  const setupNFCListeners = useCallback(() => {
    console.log("========================================");
    console.log("Setting up NFC listeners...");
    console.log("PassportReader module available?", !!PassportReader);
    console.log("========================================");
    
    if (!PassportReader) {
      console.error("❌ PassportReader module is not available!");
      addLog("❌ Error: PassportReader module not found");
      return () => {};
    }
    
    const eventEmitter = new NativeEventEmitter(PassportReader);
    console.log("NativeEventEmitter created:", eventEmitter);
    
    const subscriptions: any[] = [];

    // NFC Tag Detected
    console.log("Adding listener: onNFCDetected");
    subscriptions.push(
      eventEmitter.addListener("onNFCDetected", (event: NFCEvent) => {
        console.log("📱 onNFCDetected event received:", event);
        addLog("✓ NFC Tag Detected!");
        addLog(`Tag ID: ${event.tagId}`);
        if (event.techList) {
          addLog(`Tech: ${event.techList.join(", ")}`);
        }
      })
    );

    // NFC Connected
    console.log("Adding listener: onNFCConnected");
    subscriptions.push(
      eventEmitter.addListener("onNFCConnected", (event: NFCEvent) => {
        console.log("🔗 onNFCConnected event received:", event);
        addLog("✓ Connected to NFC Chip");
        addLog(`Timeout: ${event.timeout}ms`);
        addLog(`Max Length: ${event.maxTransceiveLength} bytes`);
        addLog(`Extended Length: ${event.extendedLengthSupported}`);
      })
    );

    // Raw Data Read
    console.log("Adding listener: onRawDataRead");
    subscriptions.push(
      eventEmitter.addListener("onRawDataRead", (event: NFCEvent) => {
        console.log("📦 onRawDataRead event received:", event);
        console.log("📦 Raw bytes:", event.bytes);
        console.log("📦 Hex dump lines:", event.hexDump);
        
        addLog("========================================");
        addLog("📦 PHASE 1 COMPLETE: Raw Data Read");
        addLog("========================================");
        addLog(`✓ Status: ${event.statusWord} - ${event.statusMessage}`);
        addLog(`✓ SW1: 0x${event.sw1?.toString(16).toUpperCase().padStart(2, '0')} SW2: 0x${event.sw2?.toString(16).toUpperCase().padStart(2, '0')}`);
        addLog(`✓ Data Length: ${event.responseLength} bytes`);
        if (event.bytes) {
          addLog(`✓ Response: ${event.bytes.slice(0, 20).map((b: number) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ')}${event.bytes.length > 20 ? '...' : ''}`);
        }
        addLog("");

        setRawData(event);

        if (event.success) {
          const bytesPreview = event.bytes 
            ? event.bytes.slice(0, 16).map(b => b.toString(16).toUpperCase().padStart(2, '0')).join(' ')
            : event.responseHex?.substring(0, 47);
          
          Alert.alert(
            "Success!",
            `Successfully read raw data from ${documentTypeRef.current === 'id_card' ? 'ID card' : 'passport'} chip.\n\n` +
              `Status: ${event.statusWord}\n` +
              `Bytes: ${bytesPreview}${event.bytes && event.bytes.length > 16 ? '...' : ''}`,
            [{ text: "OK" }]
          );
        }
      })
    );

    // Read Complete
    console.log("Adding listener: onReadComplete");
    subscriptions.push(
      eventEmitter.addListener("onReadComplete", (event: NFCEvent) => {
        console.log("✅ onReadComplete event received:", event);
        addLog(`✓ Phase ${event.phase} Complete`);
        addLog(event.message || "Read operation completed");
        setIsReading(false);
      })
    );

    // Read Progress
    console.log("Adding listener: onReadProgress");
    subscriptions.push(
      eventEmitter.addListener("onReadProgress", (event: NFCEvent) => {
        const message = event.message || "";
        const phase = event.phase || "";
        console.log(`📊 Phase: ${phase} - ${message}`);
        if (message) {
          setReadProgress(message);
          addLog(`📊 [${phase.toUpperCase()}] ${message}`);
        }
      })
    );

    // Error
    console.log("Adding listener: onError");
    subscriptions.push(
      eventEmitter.addListener("onError", (event: NFCEvent) => {
        console.log("❌ onError event received:", event);
        addLog(`✗ Error: ${event.message}`);
        addLog(`Type: ${event.type}`);
        setIsReading(false);
        setIsReadingFull(false);

        Alert.alert(
          "Error",
          event.message || `An error occurred while reading the ${documentTypeRef.current === 'id_card' ? 'ID card' : 'passport'}.`,
          [{ text: "OK" }]
        );
      })
    );

    console.log(`✓ Successfully set up ${subscriptions.length} NFC listeners`);
    console.log("Listener IDs:", subscriptions.map(s => s));

    // Return cleanup function
    return () => {
      console.log("🧹 Cleaning up NFC listeners...");
      subscriptions.forEach((subscription, index) => {
        try {
          subscription.remove();
          console.log(`  Removed listener ${index + 1}`);
        } catch (error) {
          console.warn(`Error removing listener ${index + 1}:`, error);
        }
      });
    };
  }, [addLog]);

  // Load MRZ data for the selected document type
  const loadMRZData = useCallback(async (type: 'id_card' | 'passport') => {
    try {
      const storedLines = await retrieveMRZ(type);
      const mrzLines = storedLines || (type === 'id_card' ? MRZ_ID_CARD_LINES : MRZ_PASSPORT_LINES);
      
      const extracted = validateAndExtractMRZ(mrzLines, type);
      if (extracted) {
        setMrzData({
          documentNumber: extracted.documentNumber,
          dateOfBirth: extracted.dateOfBirth,
          dateOfExpiry: extracted.dateOfExpiry,
          dateOfBirthMRZ: extracted.dateOfBirthMRZ,
          dateOfExpiryMRZ: extracted.dateOfExpiryMRZ,
        });
        addLog(`✅ Loaded ${type} MRZ data`);
        console.log(`Loaded ${type} MRZ:`, extracted);
      } else {
        addLog(`❌ Failed to validate ${type} MRZ`);
      }
    } catch (error) {
      console.error(`Error loading ${type} MRZ:`, error);
      addLog(`❌ Error loading ${type} MRZ`);
    }
  }, [addLog]);
  
  // Initialize MRZ data and store securely
  useEffect(() => {
    const initializeMRZ = async () => {
      try {
        // Check if we have stored MRZ data
        const hasStoredIdCard = await hasStoredMRZ('id_card');
        const hasStoredPassport = await hasStoredMRZ('passport');
        
        // Store default MRZ codes if not already stored
        if (!hasStoredIdCard) {
          await storeMRZ(MRZ_ID_CARD_LINES, 'id_card');
          addLog("✅ ID Card MRZ stored securely");
        }
        if (!hasStoredPassport) {
          await storeMRZ(MRZ_PASSPORT_LINES, 'passport');
          addLog("✅ Passport MRZ stored securely");
        }
        
        // Load MRZ data for current document type
        await loadMRZData(documentType);
      } catch (error) {
        console.error("Error initializing MRZ:", error);
        addLog(`❌ Error initializing MRZ: ${error}`);
      }
    };
    
    initializeMRZ();
  }, [documentType, addLog, loadMRZData]);

  useEffect(() => {
    console.log("========================================");
    console.log("🚀 Component mounted / useEffect triggered");
    console.log("========================================");
    
    checkNFCStatus();
    const cleanup = setupNFCListeners();

    return () => {
      console.log("========================================");
      console.log("🔚 Component unmounting / useEffect cleanup");
      console.log("========================================");
      cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Empty deps - only run once on mount to avoid listener cleanup/recreation

  const startNFCReading = async () => {
    try {
      console.log("========================================");
      console.log("👆 START NFC SCAN BUTTON PRESSED");
      console.log("========================================");
      
      addLog("========================================");
      addLog("Starting NFC Reader...");
      addLog("========================================");

      console.log("Calling PassportReader.startNFCReader()...");
      await PassportReader.startNFCReader();
      console.log("✓ PassportReader.startNFCReader() returned successfully");
      
      setIsReading(true);

      addLog("✓ NFC Reader started");
      addLog(`📱 Please hold your ${documentType === 'id_card' ? 'ID card' : 'passport'} against the back of your phone`);
      
      console.log("Now waiting for NFC tag detection...");
      console.log("Listeners should be active and ready to receive events");

      Alert.alert(
        "Ready to Scan",
        `Hold your ${documentType === 'id_card' ? 'ID card' : 'passport'} against the back of your phone.\n\n` +
          "Keep it steady until the scan completes.",
        [{ text: "OK" }]
      );
    } catch (error: any) {
      console.error("❌ Error starting NFC reader:", error);
      addLog(`✗ Error: ${error.message}`);

      Alert.alert("Error", error.message || "Failed to start NFC reader", [
        { text: "OK" },
      ]);
    }
  };

  const cancelReading = async () => {
    try {
      await PassportReader.cancelRead();
      setIsReading(false);
      addLog("✗ Reading cancelled");
    } catch (error) {
      console.error("Error cancelling read:", error);
    }
  };

  const clearLogs = () => {
    setLogs([]);
    setRawData(null);
    setPassportData(null);
    setReadProgress("");
  };

  const generateZKProof = () => {
    if (!passportData) {
      Alert.alert("Error", "No passport data available. Please read the passport first.");
      return;
    }

    // Check if we have the required data
    if (!passportData.dg1Base64 || !passportData.sodBase64) {
      Alert.alert(
        "Error",
        "Missing required data for ZK proof generation.\n\n" +
          "DG1 Base64: " + (passportData.dg1Base64 ? "✓" : "✗") + "\n" +
          "SOD Base64: " + (passportData.sodBase64 ? "✓" : "✗")
      );
      return;
    }

    // Get current date
    const now = new Date();
    const currentDate = [now.getFullYear(), now.getMonth() + 1, now.getDate()];

    // Prepare the ZK proof request payload
    const zkProofPayload = {
      dg1_base64: passportData.dg1Base64,
      sod_base64: passportData.sodBase64,
      age_to_verify: 18,
      current_date: currentDate,
    };

    // Convert to JSON string
    const jsonString = JSON.stringify(zkProofPayload, null, 2);

    // Log to frontend
    addLog("========================================");
    addLog("🔐 ZK PROOF GENERATION REQUEST");
    addLog("========================================");
    addLog("");
    addLog("JSON Payload:");
    addLog(jsonString);
    addLog("");
    addLog("========================================");

    // Log to console (backend)
    console.log("========================================");
    console.log("🔐 ZK PROOF GENERATION REQUEST");
    console.log("========================================");
    console.log("");
    console.log("JSON Payload:");
    console.log(jsonString);
    console.log("");
    console.log("========================================");

    // Show alert with the JSON
    Alert.alert(
      "ZK Proof Request Generated",
      "The JSON payload has been generated and logged.\n\n" +
        "Check the logs section below for the full JSON.",
      [{ text: "OK" }]
    );
  };

  const readFullPassport = async () => {
    if (!mrzData) {
      Alert.alert("Error", "MRZ data not loaded. Please wait for initialization.");
      return;
    }
    
    try {
      setIsReadingFull(true);
      setReadProgress(`Starting full ${documentType} read...`);
      addLog("========================================");
      addLog(`Starting Full ${documentType === 'id_card' ? 'ID Card' : 'Passport'} Read...`);
      addLog(`Document Number: ${mrzData.documentNumber}`);
      addLog(`Date of Birth: ${mrzData.dateOfBirth} (${mrzData.dateOfBirthMRZ} for BAC)`);
      addLog(`Date of Expiry: ${mrzData.dateOfExpiry} (${mrzData.dateOfExpiryMRZ} for BAC)`);
      addLog("========================================");

      const result = await PassportReader.readFullPassport(
        mrzData.documentNumber,
        mrzData.dateOfBirth,
        mrzData.dateOfExpiry
      );

      console.log("Full passport data received:", result);
      setPassportData(result);
      setIsReadingFull(false);
      setReadProgress("");

      addLog("========================================");
      addLog(`📖 PHASE 2 COMPLETE: Full ${documentType === 'id_card' ? 'ID Card' : 'Passport'} Data`);
      addLog("========================================");
      
      // MRZ Data
      addLog("📋 MRZ Information:");
      addLog(`  • Document: ${result.documentCode}`);
      addLog(`  • Number: ${result.documentNumber}`);
      addLog(`  • Issuing State: ${result.issuingState}`);
      addLog(`  • Name: ${result.primaryIdentifier} ${result.secondaryIdentifier}`);
      addLog(`  • Nationality: ${result.nationality}`);
      addLog(`  • DOB: ${result.dateOfBirth}`);
      addLog(`  • Expiry: ${result.dateOfExpiry}`);
      addLog(`  • Gender: ${result.gender}`);
      addLog("");
      
      // Photo
      if (result.photo) {
        addLog("📸 Photo Data:");
        addLog(`  • Format: ${result.photo.mimeType}`);
        addLog(`  • Dimensions: ${result.photo.width}×${result.photo.height}px`);
        addLog(`  • Size: ${Math.round(result.photo.base64.length * 0.75 / 1024)}KB`);
        addLog("");
      }
      
      // Security Info
      addLog("🔐 Security Information:");
      addLog(`  • Digest Algorithm: ${result.digestAlgorithm}`);
      addLog(`  • Signature Algorithm: ${result.signatureAlgorithm}`);
      addLog("");
      
      // Passive Authentication
      if (result.passiveAuth) {
        addLog("🔒 Passive Authentication Results:");
        addLog(`  • Overall Status: ${result.passiveAuth.success ? "✓ VERIFIED" : "✗ FAILED"}`);
        addLog(`  • Data Group Hashes: ${result.passiveAuth.dataGroupHashesValid ? "✓ Valid" : "✗ Invalid"}`);
        addLog(`  • Digital Signature: ${result.passiveAuth.signatureValid ? "✓ Valid" : "✗ Invalid"}`);
        addLog(`  • Certificate Chain: ${result.passiveAuth.certificateChainValid ? "✓ Valid" : "⚠ Not Verified"}`);
        
        if (result.passiveAuth.errors && result.passiveAuth.errors.length > 0) {
          addLog("  ⚠ Validation Warnings/Errors:");
          result.passiveAuth.errors.forEach((error: string) => {
            addLog(`    • ${error}`);
          });
        }
        addLog("");
      }
      
      // Data Groups Summary
      addLog("========================================");
      addLog("📊 DATA GROUPS SUMMARY");
      addLog("========================================");
      addLog("");
      addLog("📝 About Hash Verification:");
      addLog("  Hash verification is part of Passive Authentication (PA), a security");
      addLog("  mechanism that ensures passport data integrity and authenticity.");
      addLog("");
      addLog("  How it works:");
      addLog("  1. The issuing authority calculates a hash (SHA-256 digest) of each");
      addLog("     data group (DG1, DG2, DG11, DG12, DG14) when the passport is issued.");
      addLog("  2. These hashes are stored in the SOD (Security Object Document) and");
      addLog("     digitally signed by the issuing authority's certificate.");
      addLog("  3. When reading the passport, we:");
      addLog("     • Calculate the hash of each data group we read");
      addLog("     • Compare it with the expected hash from the SOD");
      addLog("     • If they match: ✓ Data is authentic and unmodified");
      addLog("     • If they differ: ✗ Data may have been tampered with");
      addLog("");
      addLog("  Note: DG11, DG12, and DG14 are optional data groups. A hash mismatch");
      addLog("  for these groups doesn't fail overall authentication, but indicates");
      addLog("  potential data integrity issues.");
      addLog("");
      
      
      // DG1 (MRZ)
      addLog("DG1 (Machine Readable Zone):");
      addLog("-----");
      addLog(`  Document Code: ${result.documentCode || "N/A"}`);
      addLog(`  Document Number: ${result.documentNumber || "N/A"}`);
      addLog(`  Issuing State: ${result.issuingState || "N/A"}`);
      addLog(`  Name: ${result.primaryIdentifier || ""} ${result.secondaryIdentifier || ""}`.trim() || "N/A");
      addLog(`  Nationality: ${result.nationality || "N/A"}`);
      addLog(`  Date of Birth: ${result.dateOfBirth || "N/A"}`);
      addLog(`  Date of Expiry: ${result.dateOfExpiry || "N/A"}`);
      addLog(`  Gender: ${result.gender || "N/A"}`);
      addLog("");
      
      // DG2 (Photo)
      addLog("DG2 (Facial Biometric):");
      addLog("-----");
      if (result.photo) {
        addLog(`  Format: ${result.photo.mimeType || "N/A"}`);
        addLog(`  Dimensions: ${result.photo.width || "N/A"}×${result.photo.height || "N/A"}px`);
        addLog(`  Size: ${Math.round(result.photo.base64.length * 0.75 / 1024)}KB`);
        addLog(`  Status: ✓ Present`);
      } else {
        addLog(`  Status: ✗ Not available`);
      }
      addLog("");
      
      // DG11 (Additional Personal Details)
      addLog("DG11 (Additional Personal Details):");
      addLog("-----");
      if (result.dg11) {
        addLog(`  Full Name: ${result.dg11.fullName || "N/A"}`);
        addLog(`  Personal Number: ${result.dg11.personalNumber || "N/A"}`);
        addLog(`  Place of Birth: ${result.dg11.placeOfBirth || "N/A"}`);
        addLog(`  Date of Birth: ${result.dg11.dateOfBirth || "N/A"}`);
        addLog(`  Gender: ${result.dg11.gender || "N/A"}`);
        addLog(`  Nationality: ${result.dg11.nationality || "N/A"}`);
        addLog(`  Residence Address: ${result.dg11.residenceAddress || "N/A"}`);
        addLog(`  Telephone: ${result.dg11.telephone || "N/A"}`);
        addLog(`  Profession: ${result.dg11.profession || "N/A"}`);
        addLog(`  Title: ${result.dg11.title || "N/A"}`);
        addLog(`  Personal Summary: ${result.dg11.personalSummary || "N/A"}`);
        if (result.dg11.otherNames && result.dg11.otherNames.length > 0) {
          addLog(`  Other Names: ${result.dg11.otherNames.join(", ")}`);
        } else {
          addLog(`  Other Names: N/A`);
        }
        if (result.passiveAuth?.dg11HashValid !== undefined) {
          const hashStatus = result.passiveAuth.dg11HashValid ? "✓ Valid" : "✗ Invalid";
          addLog(`  Hash Verification: ${hashStatus}`);
          if (result.passiveAuth.dg11HashCalculated && result.passiveAuth.dg11HashExpected) {
            addLog(`    • Calculated Hash: ${result.passiveAuth.dg11HashCalculated.substring(0, 20)}...`);
            addLog(`    • Expected Hash:  ${result.passiveAuth.dg11HashExpected.substring(0, 20)}...`);
            addLog(`    • Explanation: ${result.passiveAuth.dg11HashValid 
              ? "Hash matches! DG11 data is authentic and unmodified." 
              : "Hash mismatch! DG11 data may have been tampered with or corrupted."}`);
          }
        }
        addLog(`  Status: ✓ Present`);
      } else {
        addLog(`  Status: ✗ Not available`);
      }
      addLog("");
      
      // DG12 (Additional Document Details)
      addLog("DG12 (Additional Document Details):");
      addLog("-----");
      if (result.dg12) {
        addLog(`  Issuing Authority: ${result.dg12.issuingAuthority || "N/A"}`);
        addLog(`  Date of Issue: ${result.dg12.dateOfIssue || "N/A"}`);
        addLog(`  Name of Holder: ${result.dg12.nameOfHolder || "N/A"}`);
        addLog(`  Other Document Details: ${result.dg12.otherDocumentDetails || "N/A"}`);
        addLog(`  Tax/Exit Requirements: ${result.dg12.taxOrExitRequirements || "N/A"}`);
        if (result.dg12.endorsements && result.dg12.endorsements.length > 0) {
          addLog(`  Endorsements: ${result.dg12.endorsements.join(", ")}`);
        } else {
          addLog(`  Endorsements: N/A`);
        }
        addLog(`  Image of Front: ${result.dg12.imageOfFront ? "✓ Present" : "N/A"}`);
        addLog(`  Image of Rear: ${result.dg12.imageOfRear ? "✓ Present" : "N/A"}`);
        if (result.passiveAuth?.dg12HashValid !== undefined) {
          const hashStatus = result.passiveAuth.dg12HashValid ? "✓ Valid" : "✗ Invalid";
          addLog(`  Hash Verification: ${hashStatus}`);
          if (result.passiveAuth.dg12HashCalculated && result.passiveAuth.dg12HashExpected) {
            addLog(`    • Calculated Hash: ${result.passiveAuth.dg12HashCalculated.substring(0, 20)}...`);
            addLog(`    • Expected Hash:  ${result.passiveAuth.dg12HashExpected.substring(0, 20)}...`);
            addLog(`    • Explanation: ${result.passiveAuth.dg12HashValid 
              ? "Hash matches! DG12 data is authentic and unmodified." 
              : "Hash mismatch! DG12 data may have been tampered with or corrupted."}`);
          }
        }
        addLog(`  Status: ✓ Present`);
      } else {
        addLog(`  Status: ✗ Not available`);
      }
      addLog("");
      
      // DG14 (Security Options)
      addLog("DG14 (Security Options):");
      addLog("-----");
      if (result.dg14) {
        addLog(`  PACE Supported: ${result.dg14.paceSupported ? "✓ Yes" : "✗ No"}`);
        if (result.dg14.paceInfo) {
          addLog(`  PACE Info: ${result.dg14.paceInfo}`);
        }
        addLog(`  Chip Authentication Supported: ${result.dg14.chipAuthenticationSupported ? "✓ Yes" : "✗ No"}`);
        if (result.dg14.chipAuthenticationInfo) {
          addLog(`  Chip Authentication Info: ${result.dg14.chipAuthenticationInfo}`);
        }
        addLog(`  Active Authentication Supported: ${result.dg14.activeAuthenticationSupported ? "✓ Yes" : "✗ No"}`);
        if (result.dg14.activeAuthenticationInfo) {
          addLog(`  Active Authentication Info: ${result.dg14.activeAuthenticationInfo}`);
        }
        addLog(`  Terminal Authentication Supported: ${result.dg14.terminalAuthenticationSupported ? "✓ Yes" : "✗ No"}`);
        if (result.dg14.terminalAuthenticationInfo) {
          addLog(`  Terminal Authentication Info: ${result.dg14.terminalAuthenticationInfo}`);
        }
        if (result.dg14.supportedProtocols && result.dg14.supportedProtocols.length > 0) {
          addLog(`  Supported Protocols: ${result.dg14.supportedProtocols.join(", ")}`);
        } else {
          addLog(`  Supported Protocols: N/A`);
        }
        if (result.passiveAuth?.dg14HashValid !== undefined) {
          const hashStatus = result.passiveAuth.dg14HashValid ? "✓ Valid" : "✗ Invalid";
          addLog(`  Hash Verification: ${hashStatus}`);
          if (result.passiveAuth.dg14HashCalculated && result.passiveAuth.dg14HashExpected) {
            addLog(`    • Calculated Hash: ${result.passiveAuth.dg14HashCalculated.substring(0, 20)}...`);
            addLog(`    • Expected Hash:  ${result.passiveAuth.dg14HashExpected.substring(0, 20)}...`);
            addLog(`    • Explanation: ${result.passiveAuth.dg14HashValid 
              ? "Hash matches! DG14 data is authentic and unmodified." 
              : "Hash mismatch! DG14 data may have been tampered with or corrupted."}`);
          }
        }
        addLog(`  Status: ✓ Present`);
      } else {
        addLog(`  Status: ✗ Not available`);
      }
      addLog("");
      
      addLog("========================================");
      addLog(`✅ ${documentType === 'id_card' ? 'ID CARD' : 'PASSPORT'} READ SUCCESSFULLY`);
      addLog("========================================");

      Alert.alert(
        "Success!",
        `${documentType === 'id_card' ? 'ID Card' : 'Passport'} data read successfully!\n\n` +
          `Document Number: ${result.documentNumber}\n` +
          `Name: ${result.primaryIdentifier} ${result.secondaryIdentifier}\n` +
          `Nationality: ${result.nationality}`,
        [{ text: "OK" }]
      );
    } catch (error: any) {
      console.error("Error reading full passport:", error);
      setIsReadingFull(false);
      setReadProgress("");
      addLog(`✗ Error: ${error.message}`);

      Alert.alert("Error", error.message || `Failed to read ${documentType === 'id_card' ? 'ID card' : 'passport'} data`, [
        { text: "OK" },
      ]);
    }
  };

  return (
    <ScrollView 
      style={styles.container}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={true}
    >
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>NFC Document Reader</Text>
        <Text style={styles.subtitle}>Phase 1: Raw Data | Phase 2: Full Read</Text>
      </View>

      {/* Document Type Selector */}
      <View style={styles.documentTypeContainer}>
        <Text style={styles.documentTypeLabel}>Document Type:</Text>
        <View style={styles.documentTypeButtons}>
          <TouchableOpacity
            style={[
              styles.documentTypeButton,
              documentType === 'id_card' && styles.documentTypeButtonActive
            ]}
            onPress={() => {
              setDocumentType('id_card');
              loadMRZData('id_card');
            }}
          >
            <Text style={[
              styles.documentTypeButtonText,
              documentType === 'id_card' && styles.documentTypeButtonTextActive
            ]}>
              ID Card
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.documentTypeButton,
              documentType === 'passport' && styles.documentTypeButtonActive
            ]}
            onPress={() => {
              setDocumentType('passport');
              loadMRZData('passport');
            }}
          >
            <Text style={[
              styles.documentTypeButtonText,
              documentType === 'passport' && styles.documentTypeButtonTextActive
            ]}>
              Passport
            </Text>
          </TouchableOpacity>
        </View>
        {mrzData && (
          <Text style={styles.mrzInfo}>
            Using: {mrzData.documentNumber} | {mrzData.dateOfBirth} | {mrzData.dateOfExpiry}
          </Text>
        )}
      </View>

      {/* Status Cards */}
      <View style={styles.statusContainer}>
        <View
          style={[
            styles.statusCard,
            isNFCSupported ? styles.statusSuccess : styles.statusError,
          ]}
        >
          <Text style={styles.statusLabel}>NFC Support</Text>
          <Text style={styles.statusValue}>
            {isNFCSupported ? "✓ Yes" : "✗ No"}
          </Text>
        </View>

        <View
          style={[
            styles.statusCard,
            isNFCEnabled ? styles.statusSuccess : styles.statusError,
          ]}
        >
          <Text style={styles.statusLabel}>NFC Enabled</Text>
          <Text style={styles.statusValue}>
            {isNFCEnabled ? "✓ Yes" : "✗ No"}
          </Text>
        </View>
      </View>

      {/* Raw Data Display */}
      {rawData && (
        <View style={styles.dataContainer}>
          <Text style={styles.dataTitle}>Last Response:</Text>
          
          <View style={styles.dataRow}>
            <Text style={styles.dataLabel}>Status:</Text>
            <Text
              style={[
                styles.dataValue,
                rawData.success ? styles.successText : styles.errorText,
              ]}
            >
              {rawData.statusWord}
            </Text>
          </View>
          
          <View style={styles.dataRow}>
            <Text style={styles.dataLabel}>Message:</Text>
            <Text style={styles.dataValue}>{rawData.statusMessage}</Text>
          </View>
          
          <View style={styles.dataRow}>
            <Text style={styles.dataLabel}>Length:</Text>
            <Text style={styles.dataValue}>{rawData.responseLength} bytes</Text>
          </View>
          
          {rawData.sw1 !== undefined && rawData.sw2 !== undefined && (
            <>
              <View style={styles.dataRow}>
                <Text style={styles.dataLabel}>SW1:</Text>
                <Text style={styles.dataValueMono}>
                  0x{rawData.sw1.toString(16).toUpperCase().padStart(2, '0')} ({rawData.sw1})
                </Text>
              </View>
              <View style={styles.dataRow}>
                <Text style={styles.dataLabel}>SW2:</Text>
                <Text style={styles.dataValueMono}>
                  0x{rawData.sw2.toString(16).toUpperCase().padStart(2, '0')} ({rawData.sw2})
                </Text>
              </View>
            </>
          )}
          
          <View style={styles.separator} />
          
          <Text style={styles.dataSubtitle}>Hex Dump:</Text>
          <ScrollView 
            style={styles.hexDumpScroll}
            horizontal={true}
            showsHorizontalScrollIndicator={true}
          >
            <View>
              {rawData.hexDump && rawData.hexDump.map((line, index) => (
                <Text key={index} style={styles.hexDumpLine}>
                  {line}
                </Text>
              ))}
            </View>
          </ScrollView>
          
          {rawData.bytes && rawData.bytes.length > 0 && (
            <>
              <View style={styles.separator} />
              <Text style={styles.dataSubtitle}>Raw Bytes ({rawData.bytes.length}):</Text>
              <ScrollView style={styles.bytesScroll}>
                <Text style={styles.bytesText}>
                  {rawData.bytes.map((b, i) => {
                    const hex = b.toString(16).toUpperCase().padStart(2, '0');
                    const separator = (i + 1) % 16 === 0 ? '\n' : ' ';
                    return hex + separator;
                  }).join('')}
                </Text>
              </ScrollView>
              
              <View style={styles.separator} />
              <Text style={styles.dataSubtitle}>Decimal Bytes:</Text>
              <ScrollView style={styles.bytesScroll}>
                <Text style={styles.bytesText}>
                  {rawData.bytes.map((b, i) => {
                    const dec = b.toString().padStart(3, ' ');
                    const separator = (i + 1) % 16 === 0 ? '\n' : ' ';
                    return dec + separator;
                  }).join('')}
                </Text>
              </ScrollView>
            </>
          )}
        </View>
      )}

      {/* Full Read Button */}
      {rawData && !passportData && (
        <View style={styles.fullReadContainer}>
          {readProgress && (
            <View style={styles.progressContainer}>
              <ActivityIndicator size="small" color="#007AFF" />
              <Text style={styles.progressText}>{readProgress}</Text>
            </View>
          )}
          
          <TouchableOpacity
            style={[
              styles.button,
              styles.fullReadButton,
              (isReadingFull || !rawData) && styles.buttonDisabled,
            ]}
            onPress={readFullPassport}
            disabled={isReadingFull || !rawData}
          >
            <Text style={styles.buttonText}>
              {isReadingFull ? "Reading..." : `📖 Read Full ${documentType === 'id_card' ? 'ID Card' : 'Passport'} Data`}
            </Text>
          </TouchableOpacity>
          
          {mrzData && (
            <>
              <Text style={styles.fullReadHint}>
                Using {documentType === 'id_card' ? 'ID Card' : 'Passport'} MRZ Data:
              </Text>
              <Text style={styles.fullReadHint}>
                {mrzData.documentNumber} | {mrzData.dateOfBirth} | {mrzData.dateOfExpiry}
              </Text>
            </>
          )}
        </View>
      )}

      {/* Passport Data Display */}
      {passportData && (
        <View style={styles.dataContainer}>
          <Text style={styles.dataTitle}>{documentType === 'id_card' ? 'ID Card' : 'Passport'} Data:</Text>
          
          <View style={styles.dataRow}>
            <Text style={styles.dataLabel}>Document Code:</Text>
            <Text style={styles.dataValue}>{passportData.documentCode}</Text>
          </View>
          
          <View style={styles.dataRow}>
            <Text style={styles.dataLabel}>Issuing State:</Text>
            <Text style={styles.dataValue}>{passportData.issuingState}</Text>
          </View>
          
          <View style={styles.dataRow}>
            <Text style={styles.dataLabel}>Document Number:</Text>
            <Text style={styles.dataValue}>{passportData.documentNumber}</Text>
          </View>
          
          <View style={styles.dataRow}>
            <Text style={styles.dataLabel}>Name:</Text>
            <Text style={styles.dataValue}>
              {passportData.primaryIdentifier} {passportData.secondaryIdentifier}
            </Text>
          </View>
          
          <View style={styles.dataRow}>
            <Text style={styles.dataLabel}>Date of Birth:</Text>
            <Text style={styles.dataValue}>{passportData.dateOfBirth}</Text>
          </View>
          
          <View style={styles.dataRow}>
            <Text style={styles.dataLabel}>Gender:</Text>
            <Text style={styles.dataValue}>{passportData.gender}</Text>
          </View>
          
          <View style={styles.dataRow}>
            <Text style={styles.dataLabel}>Date of Expiry:</Text>
            <Text style={styles.dataValue}>{passportData.dateOfExpiry}</Text>
          </View>
          
          <View style={styles.dataRow}>
            <Text style={styles.dataLabel}>Nationality:</Text>
            <Text style={styles.dataValue}>{passportData.nationality}</Text>
          </View>
          
          {/* Photo Display */}
          {passportData.photo && (
            <>
              <View style={styles.separator} />
              <Text style={styles.dataSubtitle}>📸 {documentType === 'id_card' ? 'ID Card' : 'Passport'} Photo:</Text>
              <View style={styles.photoContainer}>
                <Image
                  source={{ uri: `data:${passportData.photo.mimeType};base64,${passportData.photo.base64}` }}
                  style={styles.passportPhoto}
                  resizeMode="contain"
                />
                <Text style={styles.photoInfo}>
                  {passportData.photo.width} × {passportData.photo.height} px
                </Text>
              </View>
            </>
          )}
          
          <View style={styles.separator} />
          
          <Text style={styles.dataSubtitle}>MRZ:</Text>
          <Text style={styles.mrzText}>{passportData.mrz}</Text>
          
          <View style={styles.separator} />
          
          <Text style={styles.dataSubtitle}>Security Info:</Text>
          <View style={styles.dataRow}>
            <Text style={styles.dataLabel}>Digest Algorithm:</Text>
            <Text style={styles.dataValue}>{passportData.digestAlgorithm}</Text>
          </View>
          <View style={styles.dataRow}>
            <Text style={styles.dataLabel}>Signature Algorithm:</Text>
            <Text style={styles.dataValue}>{passportData.signatureAlgorithm}</Text>
          </View>
          
          {/* Passive Authentication Results */}
          {passportData.passiveAuth && (
            <>
              <View style={styles.separator} />
              <Text style={styles.dataSubtitle}>🔐 Passive Authentication:</Text>
              
              <View style={[
                styles.authResultContainer,
                passportData.passiveAuth.success ? styles.authSuccess : styles.authFailed
              ]}>
                <Text style={styles.authResultTitle}>
                  {passportData.passiveAuth.success ? "✓ VERIFIED" : "✗ VERIFICATION FAILED"}
                </Text>
                
                <View style={styles.authChecks}>
                  <View style={styles.authCheckRow}>
                    <Text style={passportData.passiveAuth.dataGroupHashesValid ? styles.checkSuccess : styles.checkFailed}>
                      {passportData.passiveAuth.dataGroupHashesValid ? "✓" : "✗"}
                    </Text>
                    <Text style={styles.authCheckLabel}>Data Group Hashes</Text>
                  </View>
                  
                  <View style={styles.authCheckRow}>
                    <Text style={passportData.passiveAuth.signatureValid ? styles.checkSuccess : styles.checkFailed}>
                      {passportData.passiveAuth.signatureValid ? "✓" : "✗"}
                    </Text>
                    <Text style={styles.authCheckLabel}>Digital Signature</Text>
                  </View>
                  
                  <View style={styles.authCheckRow}>
                    <Text style={passportData.passiveAuth.certificateChainValid ? styles.checkSuccess : styles.checkWarning}>
                      {passportData.passiveAuth.certificateChainValid ? "✓" : "⚠"}
                    </Text>
                    <Text style={styles.authCheckLabel}>Certificate Chain</Text>
                  </View>
                </View>
                
                {passportData.passiveAuth.errors && passportData.passiveAuth.errors.length > 0 && (
                  <View style={styles.authErrors}>
                    <Text style={styles.authErrorsTitle}>Errors:</Text>
                    {passportData.passiveAuth.errors.map((error: string, index: number) => (
                      <Text key={index} style={styles.authErrorText}>• {error}</Text>
                    ))}
                  </View>
                )}
              </View>
            </>
          )}

          {/* ZK Proof Generation Button */}
          <View style={styles.separator} />
          <TouchableOpacity
            style={[
              styles.button,
              styles.zkProofButton,
              (!passportData.dg1Base64 || !passportData.sodBase64) && styles.buttonDisabled
            ]}
            onPress={generateZKProof}
            disabled={!passportData.dg1Base64 || !passportData.sodBase64}
          >
            <Text style={styles.buttonText}>🔐 Generar Prueba ZK</Text>
          </TouchableOpacity>
          {(!passportData.dg1Base64 || !passportData.sodBase64) && (
            <Text style={styles.zkProofHint}>
              Datos DG1 o SOD no disponibles. Por favor, lee el documento nuevamente.
            </Text>
          )}
        </View>
      )}

      {/* Action Buttons */}
      <View style={styles.buttonContainer}>
        {!isReading ? (
          <TouchableOpacity
            style={[
              styles.button,
              styles.primaryButton,
              (!isNFCSupported || !isNFCEnabled) && styles.buttonDisabled,
            ]}
            onPress={startNFCReading}
            disabled={!isNFCSupported || !isNFCEnabled}
          >
            <Text style={styles.buttonText}>📱 Start NFC Scan</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.scanningContainer}>
            <ActivityIndicator size="large" color="#007AFF" />
            <Text style={styles.scanningText}>
              Hold {documentType === 'id_card' ? 'ID card' : 'passport'} against phone...
            </Text>
            <TouchableOpacity
              style={[styles.button, styles.cancelButton]}
              onPress={cancelReading}
            >
              <Text style={styles.buttonText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        )}

        <TouchableOpacity
          style={[styles.button, styles.secondaryButton]}
          onPress={clearLogs}
        >
          <Text style={styles.secondaryButtonText}>Clear Logs</Text>
        </TouchableOpacity>
      </View>

      {/* Logs Display */}
      <View style={styles.logsContainer}>
        <Text style={styles.logsTitle}>Logs:</Text>
        <ScrollView 
          style={styles.logsScroll}
          nestedScrollEnabled={true}
        >
          {logs.length === 0 ? (
            <Text style={styles.logsEmpty}>
              No logs yet. Start a scan to see logs.
            </Text>
          ) : (
            logs.map((log, index) => (
              <Text key={index} style={styles.logItem}>
                {log}
              </Text>
            ))
          )}
        </ScrollView>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F5F5F5",
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  header: {
    marginBottom: 20,
    paddingTop: Platform.OS === "ios" ? 40 : 20,
  },
  title: {
    fontSize: 24,
    fontWeight: "bold",
    color: "#333",
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 14,
    color: "#666",
  },
  statusContainer: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 16,
  },
  statusCard: {
    flex: 1,
    padding: 12,
    borderRadius: 8,
    alignItems: "center",
  },
  statusSuccess: {
    backgroundColor: "#E8F5E9",
  },
  statusError: {
    backgroundColor: "#FFEBEE",
  },
  statusLabel: {
    fontSize: 12,
    color: "#666",
    marginBottom: 4,
  },
  statusValue: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#333",
  },
  dataContainer: {
    backgroundColor: "#FFF",
    padding: 16,
    borderRadius: 8,
    marginBottom: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  dataTitle: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#333",
    marginBottom: 12,
  },
  dataSubtitle: {
    fontSize: 14,
    fontWeight: "600",
    color: "#555",
    marginTop: 8,
    marginBottom: 8,
  },
  separator: {
    height: 1,
    backgroundColor: "#E0E0E0",
    marginVertical: 12,
  },
  dataRow: {
    flexDirection: "row",
    marginBottom: 8,
  },
  dataLabel: {
    fontSize: 14,
    color: "#666",
    width: 80,
    fontWeight: "600",
  },
  dataValue: {
    fontSize: 14,
    color: "#333",
    flex: 1,
  },
  dataValueMono: {
    fontSize: 12,
    color: "#333",
    flex: 1,
    fontFamily: Platform.OS === "ios" ? "Courier" : "monospace",
  },
  successText: {
    color: "#4CAF50",
    fontWeight: "bold",
  },
  errorText: {
    color: "#F44336",
    fontWeight: "bold",
  },
  hexDumpScroll: {
    maxHeight: 150,
    backgroundColor: "#F5F5F5",
    padding: 8,
    borderRadius: 4,
    marginBottom: 8,
  },
  hexDumpLine: {
    fontSize: 11,
    fontFamily: Platform.OS === "ios" ? "Courier" : "monospace",
    color: "#333",
    lineHeight: 16,
  },
  bytesScroll: {
    maxHeight: 100,
    backgroundColor: "#F5F5F5",
    padding: 8,
    borderRadius: 4,
    marginBottom: 8,
  },
  bytesText: {
    fontSize: 11,
    fontFamily: Platform.OS === "ios" ? "Courier" : "monospace",
    color: "#333",
    lineHeight: 16,
  },
  buttonContainer: {
    marginBottom: 16,
  },
  button: {
    padding: 16,
    borderRadius: 8,
    alignItems: "center",
    marginBottom: 8,
  },
  primaryButton: {
    backgroundColor: "#007AFF",
  },
  secondaryButton: {
    backgroundColor: "#FFF",
    borderWidth: 1,
    borderColor: "#007AFF",
  },
  cancelButton: {
    backgroundColor: "#F44336",
    marginTop: 12,
  },
  buttonDisabled: {
    backgroundColor: "#CCC",
    opacity: 0.6,
  },
  buttonText: {
    color: "#FFF",
    fontSize: 16,
    fontWeight: "600",
  },
  secondaryButtonText: {
    color: "#007AFF",
    fontSize: 16,
    fontWeight: "600",
  },
  scanningContainer: {
    alignItems: "center",
    padding: 20,
  },
  scanningText: {
    fontSize: 16,
    color: "#666",
    marginTop: 12,
    marginBottom: 8,
  },
  logsContainer: {
    minHeight: 200,
    maxHeight: 400,
    backgroundColor: "#FFF",
    borderRadius: 8,
    padding: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
    marginBottom: 16,
  },
  logsTitle: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#333",
    marginBottom: 12,
  },
  logsScroll: {
    maxHeight: 300,
  },
  logsEmpty: {
    fontSize: 14,
    color: "#999",
    fontStyle: "italic",
    textAlign: "center",
    marginTop: 20,
  },
  logItem: {
    fontSize: 12,
    color: "#333",
    fontFamily: Platform.OS === "ios" ? "Courier" : "monospace",
    marginBottom: 4,
    lineHeight: 18,
  },
  mrzContainer: {
    backgroundColor: "#FFF",
    padding: 16,
    borderRadius: 8,
    marginBottom: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  mrzTitle: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#333",
    marginBottom: 12,
  },
  inputLabel: {
    fontSize: 14,
    color: "#666",
    marginTop: 8,
    marginBottom: 4,
    fontWeight: "600",
  },
  input: {
    borderWidth: 1,
    borderColor: "#DDD",
    borderRadius: 6,
    padding: 12,
    fontSize: 14,
    color: "#333",
    backgroundColor: "#FFF",
    marginBottom: 8,
  },
  progressContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 8,
    marginBottom: 8,
  },
  progressText: {
    marginLeft: 8,
    fontSize: 14,
    color: "#666",
  },
  fullReadButton: {
    backgroundColor: "#4CAF50",
    marginTop: 8,
  },
  mrzText: {
    fontSize: 12,
    fontFamily: Platform.OS === "ios" ? "Courier" : "monospace",
    color: "#333",
    backgroundColor: "#F5F5F5",
    padding: 8,
    borderRadius: 4,
  },
  fullReadContainer: {
    backgroundColor: "#FFF",
    padding: 16,
    borderRadius: 8,
    marginBottom: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  fullReadHint: {
    fontSize: 11,
    color: "#666",
    textAlign: "center",
    marginTop: 8,
    fontStyle: "italic",
  },
  documentTypeContainer: {
    backgroundColor: "#FFF",
    padding: 16,
    borderRadius: 8,
    marginBottom: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  documentTypeLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: "#333",
    marginBottom: 8,
  },
  documentTypeButtons: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 8,
  },
  documentTypeButton: {
    flex: 1,
    padding: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: "#DDD",
    backgroundColor: "#F5F5F5",
    alignItems: "center",
  },
  documentTypeButtonActive: {
    borderColor: "#007AFF",
    backgroundColor: "#E3F2FD",
  },
  documentTypeButtonText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#666",
  },
  documentTypeButtonTextActive: {
    color: "#007AFF",
  },
  mrzInfo: {
    fontSize: 11,
    color: "#666",
    marginTop: 8,
    fontFamily: Platform.OS === "ios" ? "Courier" : "monospace",
  },
  photoContainer: {
    alignItems: "center",
    padding: 16,
    backgroundColor: "#F9F9F9",
    borderRadius: 8,
    marginTop: 8,
  },
  passportPhoto: {
    width: 200,
    height: 250,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#DDD",
    backgroundColor: "#FFF",
  },
  photoInfo: {
    fontSize: 12,
    color: "#666",
    marginTop: 8,
  },
  authResultContainer: {
    marginTop: 12,
    padding: 16,
    borderRadius: 8,
    borderWidth: 2,
  },
  authSuccess: {
    backgroundColor: "#E8F5E9",
    borderColor: "#4CAF50",
  },
  authFailed: {
    backgroundColor: "#FFEBEE",
    borderColor: "#F44336",
  },
  authResultTitle: {
    fontSize: 16,
    fontWeight: "bold",
    marginBottom: 12,
    textAlign: "center",
  },
  authChecks: {
    marginTop: 8,
  },
  authCheckRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  authCheckLabel: {
    fontSize: 14,
    color: "#333",
    marginLeft: 8,
  },
  checkSuccess: {
    fontSize: 20,
    color: "#4CAF50",
    fontWeight: "bold",
  },
  checkFailed: {
    fontSize: 20,
    color: "#F44336",
    fontWeight: "bold",
  },
  checkWarning: {
    fontSize: 20,
    color: "#FF9800",
    fontWeight: "bold",
  },
  authErrors: {
    marginTop: 12,
    padding: 8,
    backgroundColor: "#FFF",
    borderRadius: 4,
  },
  authErrorsTitle: {
    fontSize: 13,
    fontWeight: "600",
    color: "#F44336",
    marginBottom: 4,
  },
  authErrorText: {
    fontSize: 11,
    color: "#666",
    marginBottom: 2,
  },
  zkProofButton: {
    backgroundColor: "#9C27B0",
    marginTop: 8,
  },
  zkProofHint: {
    fontSize: 11,
    color: "#666",
    textAlign: "center",
    marginTop: 8,
    fontStyle: "italic",
  },
});

export default PassportReaderScreen;
