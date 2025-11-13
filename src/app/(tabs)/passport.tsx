import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  NativeEventEmitter,
  NativeModules,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from "react-native";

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

// MRZ data from nfc.tsx
const MRZ_LINES = [
  "I<ECU0387141860<<<<<1005025570",
  "0107046M3210053ECU<SI<<<<<<<<9",
  "PADILLA<LAGUNA<<ALEX<ROLANDO<<"
];

// Extract data from MRZ
// Line 1: Document number is at position 5-14 (038714186)
// Line 2: DOB at position 0-5 (010704), DOE at position 8-13 (321005)
const extractMRZData = () => {
  const line1 = MRZ_LINES[0];
  const line2 = MRZ_LINES[1];
  
  // Document number: characters 5-13 from line 1 (9 characters, excluding check digit at position 14)
  const docNumber = line1.substring(5, 14).trim();
  
  // Date of birth: YYMMDD from line 2, convert to YYYY-MM-DD
  const dobYY = line2.substring(0, 2);
  const dobMM = line2.substring(2, 4);
  const dobDD = line2.substring(4, 6);
  const dobYear = parseInt(dobYY) < 50 ? `20${dobYY}` : `19${dobYY}`;
  const dateOfBirth = `${dobYear}-${dobMM}-${dobDD}`;
  
  // Date of expiry: YYMMDD from line 2, convert to YYYY-MM-DD
  const doeYY = line2.substring(8, 10);
  const doeMM = line2.substring(10, 12);
  const doeDD = line2.substring(12, 14);
  const doeYear = parseInt(doeYY) < 50 ? `20${doeYY}` : `19${doeYY}`;
  const dateOfExpiry = `${doeYear}-${doeMM}-${doeDD}`;
  
  return {
    documentNumber: docNumber,
    dateOfBirth,
    dateOfExpiry
  };
};

const MRZ_DATA = extractMRZData();
const DEFAULT_PASSPORT_NUMBER = MRZ_DATA.documentNumber;
const DEFAULT_DATE_OF_BIRTH = MRZ_DATA.dateOfBirth;
const DEFAULT_DATE_OF_EXPIRY = MRZ_DATA.dateOfExpiry;

// Log extracted MRZ data for debugging
console.log("========================================");
console.log("MRZ Data Extracted:");
console.log("Document Number:", DEFAULT_PASSPORT_NUMBER);
console.log("Date of Birth:", DEFAULT_DATE_OF_BIRTH);
console.log("Date of Expiry:", DEFAULT_DATE_OF_EXPIRY);
console.log("========================================");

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
        
        addLog("✓ Raw Data Received");
        addLog(`Status: ${event.statusWord} - ${event.statusMessage}`);
        addLog(`SW1: 0x${event.sw1?.toString(16).toUpperCase().padStart(2, '0')} SW2: 0x${event.sw2?.toString(16).toUpperCase().padStart(2, '0')}`);
        addLog(`Length: ${event.responseLength} bytes`);
        if (event.bytes) {
          addLog(`Bytes: ${event.bytes.map(b => b.toString(16).toUpperCase().padStart(2, '0')).join(' ')}`);
        }

        setRawData(event);

        if (event.success) {
          const bytesPreview = event.bytes 
            ? event.bytes.slice(0, 16).map(b => b.toString(16).toUpperCase().padStart(2, '0')).join(' ')
            : event.responseHex?.substring(0, 47);
          
          Alert.alert(
            "Success!",
            "Successfully read raw data from passport chip.\n\n" +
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
        console.log("📊 onReadProgress event received:", event);
        if (event.message) {
          setReadProgress(event.message);
          addLog(`📊 ${event.message}`);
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
          event.message || "An error occurred while reading the passport.",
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
      addLog("📱 Please hold your passport against the back of your phone");
      
      console.log("Now waiting for NFC tag detection...");
      console.log("Listeners should be active and ready to receive events");

      Alert.alert(
        "Ready to Scan",
        "Hold your passport against the back of your phone.\n\n" +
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

  const readFullPassport = async () => {
    try {
      setIsReadingFull(true);
      setReadProgress("Starting full passport read...");
      addLog("========================================");
      addLog("Starting Full Passport Read...");
      addLog(`Passport Number: ${DEFAULT_PASSPORT_NUMBER}`);
      addLog(`Date of Birth: ${DEFAULT_DATE_OF_BIRTH}`);
      addLog(`Date of Expiry: ${DEFAULT_DATE_OF_EXPIRY}`);
      addLog("========================================");

      const result = await PassportReader.readFullPassport(
        DEFAULT_PASSPORT_NUMBER,
        DEFAULT_DATE_OF_BIRTH,
        DEFAULT_DATE_OF_EXPIRY
      );

      console.log("Full passport data received:", result);
      setPassportData(result);
      setIsReadingFull(false);
      setReadProgress("");

      addLog("✓ Full passport read completed!");
      addLog(`MRZ: ${result.mrz}`);
      addLog(`Name: ${result.primaryIdentifier} ${result.secondaryIdentifier}`);

      Alert.alert(
        "Success!",
        "Passport data read successfully!\n\n" +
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

      Alert.alert("Error", error.message || "Failed to read passport data", [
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
        <Text style={styles.title}>NFC Passport Reader</Text>
        <Text style={styles.subtitle}>Phase 1: Raw Data | Phase 2: Full Read</Text>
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
              {isReadingFull ? "Reading..." : "📖 Read Full Passport Data"}
            </Text>
          </TouchableOpacity>
          
          <Text style={styles.fullReadHint}>
            Using: {DEFAULT_PASSPORT_NUMBER} | {DEFAULT_DATE_OF_BIRTH} | {DEFAULT_DATE_OF_EXPIRY}
          </Text>
        </View>
      )}

      {/* Passport Data Display */}
      {passportData && (
        <View style={styles.dataContainer}>
          <Text style={styles.dataTitle}>Passport Data:</Text>
          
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
              Hold passport against phone...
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
});

export default PassportReaderScreen;
