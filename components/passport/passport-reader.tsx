import PassportReader, {
    PassportData,
    PassportReaderModule,
} from "@/modules/passport.module";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    Image,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from "react-native";

const PassportReaderComponent: React.FC = () => {
  const isMountedRef = useRef(true);
  const [documentNumber, setDocumentNumber] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [dateOfExpiry, setDateOfExpiry] = useState("");
  const [isReading, setIsReading] = useState(false);
  const [readingStatus, setReadingStatus] = useState("");
  const [passportData, setPassportData] = useState<PassportData | null>(null);
  const [nfcSupported, setNfcSupported] = useState(false);
  const [nfcEnabled, setNfcEnabled] = useState(false);

  const sanitizeDocumentNumber = useCallback(
    (value: string) => value.replace(/\s+/g, "").toUpperCase(),
    []
  );

  const sanitizeMRZDate = useCallback(
    (value: string) => value.replace(/\D/g, "").slice(0, 6),
    []
  );

  const isValidMRZDate = useCallback((value: string) => /^\d{6}$/.test(value), []);

  const isValidDocumentNumber = useCallback(
    (value: string) => /^[A-Z0-9<]{6,9}$/.test(value),
    []
  );

  const handleDocumentNumberChange = useCallback(
    (value: string) => {
      setDocumentNumber(sanitizeDocumentNumber(value));
    },
    [sanitizeDocumentNumber]
  );

  const handleDateOfBirthChange = useCallback(
    (value: string) => {
      setDateOfBirth(sanitizeMRZDate(value));
    },
    [sanitizeMRZDate]
  );

  const handleDateOfExpiryChange = useCallback(
    (value: string) => {
      setDateOfExpiry(sanitizeMRZDate(value));
    },
    [sanitizeMRZDate]
  );

  const validateInputs = useCallback((): boolean => {
    const errors: string[] = [];
    const docNumber = sanitizeDocumentNumber(documentNumber);
    const dob = sanitizeMRZDate(dateOfBirth);
    const doe = sanitizeMRZDate(dateOfExpiry);

    if (!docNumber || !isValidDocumentNumber(docNumber)) {
      errors.push("Document number must be 6-9 characters (letters, numbers, or <).");
    }

    if (!isValidMRZDate(dob)) {
      errors.push("Date of birth must follow YYMMDD format.");
    }

    if (!isValidMRZDate(doe)) {
      errors.push("Date of expiry must follow YYMMDD format.");
    }

    if (errors.length) {
      Alert.alert("Invalid Details", errors.join("\n"));
      return false;
    }

    if (docNumber !== documentNumber) {
      setDocumentNumber(docNumber);
    }
    if (dob !== dateOfBirth) {
      setDateOfBirth(dob);
    }
    if (doe !== dateOfExpiry) {
      setDateOfExpiry(doe);
    }

    return true;
  }, [
    dateOfBirth,
    dateOfExpiry,
    documentNumber,
    isValidDocumentNumber,
    isValidMRZDate,
    sanitizeDocumentNumber,
    sanitizeMRZDate,
  ]);

  const checkNFCStatus = useCallback(
    async (options: { showAlerts?: boolean } = {}): Promise<{
      supported: boolean;
      enabled: boolean;
    }> => {
      const { showAlerts = true } = options;
      try {
        const supported = await PassportReader.isNFCSupported();
        const enabled = supported ? await PassportReader.isNFCEnabled() : false;

        if (isMountedRef.current) {
          setNfcSupported(supported);
          setNfcEnabled(enabled);
        }

        if (showAlerts) {
          if (!supported) {
            Alert.alert("NFC Not Supported", "This device does not support NFC");
          } else if (!enabled) {
            Alert.alert("NFC Disabled", "Please enable NFC in device settings");
          }
        }

        return { supported, enabled };
      } catch (error) {
        console.error("Error checking NFC status:", error);
        if (isMountedRef.current) {
          setNfcSupported(false);
          setNfcEnabled(false);
        }
        if (showAlerts) {
          Alert.alert("NFC Error", "Unable to determine NFC status.");
        }
        return { supported: false, enabled: false };
      }
    },
    []
  );

  const setupListeners = useCallback(() => {
    const unsubscribes: (() => void)[] = [];

    unsubscribes.push(
      PassportReader.addEventListener("onNFCReady", () => {
        if (!isMountedRef.current) {
          return;
        }
        setReadingStatus("Ready to scan. Hold passport to device...");
      })
    );

    unsubscribes.push(
      PassportReader.addEventListener("onNFCDetected", () => {
        if (!isMountedRef.current) {
          return;
        }
        setReadingStatus("Passport detected...");
      })
    );

    unsubscribes.push(
      PassportReader.addEventListener("onNFCConnected", () => {
        if (!isMountedRef.current) {
          return;
        }
        setReadingStatus("Connected to passport...");
      })
    );

    unsubscribes.push(
      PassportReader.addEventListener("onBACSuccess", () => {
        if (!isMountedRef.current) {
          return;
        }
        setReadingStatus("Authentication successful...");
      })
    );

    unsubscribes.push(
      PassportReader.addEventListener("onDG1Read", () => {
        if (!isMountedRef.current) {
          return;
        }
        setReadingStatus("Reading personal data...");
      })
    );

    unsubscribes.push(
      PassportReader.addEventListener("onDG2Read", () => {
        if (!isMountedRef.current) {
          return;
        }
        setReadingStatus("Reading photo...");
      })
    );

    unsubscribes.push(
      PassportReader.addEventListener("onReadComplete", () => {
        if (!isMountedRef.current) {
          return;
        }
        setReadingStatus("Read complete!");
        setIsReading(false);
      })
    );

    unsubscribes.push(
      PassportReader.addEventListener("onError", (error) => {
        if (!isMountedRef.current) {
          return;
        }
        const message = error?.message || "Failed to read passport";
        setReadingStatus(`Error: ${message}`);
        setIsReading(false);
        Alert.alert("Reading Error", message);
      })
    );

    return () => {
      unsubscribes.forEach((unsubscribe) => {
        try {
          unsubscribe();
        } catch (error) {
          console.warn("Failed to remove passport reader listener", error);
        }
      });
      PassportReader.removeAllListeners();
    };
  }, []);

  useEffect(() => {
    isMountedRef.current = true;

    checkNFCStatus();
    const teardown = setupListeners();

    return () => {
      isMountedRef.current = false;
      teardown();
    };
  }, [checkNFCStatus, setupListeners]);

  const handleReadPassport = useCallback(async () => {
    if (!validateInputs()) {
      return;
    }

    const { supported, enabled } = await checkNFCStatus({ showAlerts: false });

    if (!supported) {
      Alert.alert("NFC Not Supported", "This device does not support NFC");
      return;
    }

    if (!enabled) {
      Alert.alert("NFC Disabled", "Please enable NFC in device settings");
      return;
    }

    setIsReading(true);
    setReadingStatus("Initializing...");
    setPassportData(null);

    try {
      await PassportReader.startNFCReader();
      const data = await PassportReader.readPassport(
        sanitizeDocumentNumber(documentNumber),
        sanitizeMRZDate(dateOfBirth),
        sanitizeMRZDate(dateOfExpiry)
      );
      if (isMountedRef.current) {
        setPassportData(data);
      }
    } catch (error: any) {
      console.error("Error reading passport:", error);
      if (!isMountedRef.current) {
        return;
      }
      Alert.alert("Error", error?.message || "Failed to read passport");
      setIsReading(false);
    }
  }, [
    checkNFCStatus,
    dateOfBirth,
    dateOfExpiry,
    documentNumber,
    sanitizeDocumentNumber,
    sanitizeMRZDate,
    validateInputs,
  ]);

  const handleCancel = useCallback(async () => {
    try {
      await PassportReader.cancelRead();
      if (isMountedRef.current) {
        setIsReading(false);
        setReadingStatus("Cancelled");
      }
    } catch (error) {
      console.error("Error cancelling read:", error);
    }
  }, []);

  const formatDate = (mrzDate: string): string => {
    try {
      const date = PassportReaderModule.parseMRZToDate(mrzDate);
      return date.toLocaleDateString();
    } catch {
      return mrzDate;
    }
  };

  return (
    <ScrollView style={styles.container}>
      <View style={styles.content}>
        <Text style={styles.title}>Passport Reader</Text>

        {!nfcSupported && (
          <View style={styles.warningBox}>
            <Text style={styles.warningText}>
              NFC is not supported on this device
            </Text>
          </View>
        )}

        {nfcSupported && !nfcEnabled && (
          <View style={styles.warningBox}>
            <Text style={styles.warningText}>
              Please enable NFC in device settings
            </Text>
          </View>
        )}

        <View style={styles.form}>
          <Text style={styles.label}>Document Number</Text>
          <TextInput
            style={styles.input}
            value={documentNumber}
            onChangeText={handleDocumentNumberChange}
            placeholder="e.g., AB1234567"
            autoCapitalize="characters"
            editable={!isReading}
          />

          <Text style={styles.label}>Date of Birth (YYMMDD)</Text>
          <TextInput
            style={styles.input}
            value={dateOfBirth}
            onChangeText={handleDateOfBirthChange}
            placeholder="e.g., 900115"
            keyboardType="number-pad"
            maxLength={6}
            editable={!isReading}
          />

          <Text style={styles.label}>Date of Expiry (YYMMDD)</Text>
          <TextInput
            style={styles.input}
            value={dateOfExpiry}
            onChangeText={handleDateOfExpiryChange}
            placeholder="e.g., 301231"
            keyboardType="number-pad"
            maxLength={6}
            editable={!isReading}
          />

          {!isReading ? (
            <TouchableOpacity
              style={[styles.button, !nfcEnabled && styles.buttonDisabled]}
              onPress={handleReadPassport}
              disabled={!nfcEnabled}
            >
              <Text style={styles.buttonText}>Read Passport</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.cancelButton}
              onPress={handleCancel}
            >
              <Text style={styles.buttonText}>Cancel</Text>
            </TouchableOpacity>
          )}
        </View>

        {isReading && (
          <View style={styles.statusBox}>
            <ActivityIndicator size="large" color="#007AFF" />
            <Text style={styles.statusText}>{readingStatus}</Text>
          </View>
        )}

        {passportData && (
          <View style={styles.resultBox}>
            <Text style={styles.resultTitle}>Passport Information</Text>

            {passportData.photo && (
              <Image
                source={{ uri: passportData.photo }}
                style={styles.photo}
                resizeMode="contain"
              />
            )}

            <View style={styles.dataRow}>
              <Text style={styles.dataLabel}>Name:</Text>
              <Text style={styles.dataValue}>
                {passportData.mrz.primaryIdentifier.replace(/<+/g, " ")}
              </Text>
            </View>

            <View style={styles.dataRow}>
              <Text style={styles.dataLabel}>Given Names:</Text>
              <Text style={styles.dataValue}>
                {passportData.mrz.secondaryIdentifier.replace(/<+/g, " ")}
              </Text>
            </View>

            <View style={styles.dataRow}>
              <Text style={styles.dataLabel}>Document Number:</Text>
              <Text style={styles.dataValue}>
                {passportData.mrz.documentNumber}
              </Text>
            </View>

            <View style={styles.dataRow}>
              <Text style={styles.dataLabel}>Nationality:</Text>
              <Text style={styles.dataValue}>
                {passportData.mrz.nationality}
              </Text>
            </View>

            <View style={styles.dataRow}>
              <Text style={styles.dataLabel}>Date of Birth:</Text>
              <Text style={styles.dataValue}>
                {formatDate(passportData.mrz.dateOfBirth)}
              </Text>
            </View>

            <View style={styles.dataRow}>
              <Text style={styles.dataLabel}>Gender:</Text>
              <Text style={styles.dataValue}>{passportData.mrz.gender}</Text>
            </View>

            <View style={styles.dataRow}>
              <Text style={styles.dataLabel}>Date of Expiry:</Text>
              <Text style={styles.dataValue}>
                {formatDate(passportData.mrz.dateOfExpiry)}
              </Text>
            </View>

            <View style={styles.dataRow}>
              <Text style={styles.dataLabel}>Issuing State:</Text>
              <Text style={styles.dataValue}>
                {passportData.mrz.issuingState}
              </Text>
            </View>
          </View>
        )}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f5f5f5",
  },
  content: {
    padding: 20,
  },
  title: {
    fontSize: 24,
    fontWeight: "bold",
    marginBottom: 20,
    textAlign: "center",
  },
  warningBox: {
    backgroundColor: "#fff3cd",
    padding: 15,
    borderRadius: 8,
    marginBottom: 20,
  },
  warningText: {
    color: "#856404",
    textAlign: "center",
  },
  form: {
    backgroundColor: "white",
    padding: 20,
    borderRadius: 10,
    marginBottom: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 5,
    color: "#333",
  },
  input: {
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 8,
    padding: 12,
    marginBottom: 15,
    fontSize: 16,
  },
  button: {
    backgroundColor: "#007AFF",
    padding: 15,
    borderRadius: 8,
    alignItems: "center",
  },
  buttonDisabled: {
    backgroundColor: "#ccc",
  },
  cancelButton: {
    backgroundColor: "#ff3b30",
    padding: 15,
    borderRadius: 8,
    alignItems: "center",
  },
  buttonText: {
    color: "white",
    fontSize: 16,
    fontWeight: "600",
  },
  statusBox: {
    backgroundColor: "white",
    padding: 20,
    borderRadius: 10,
    alignItems: "center",
    marginBottom: 20,
  },
  statusText: {
    marginTop: 10,
    fontSize: 14,
    color: "#666",
    textAlign: "center",
  },
  resultBox: {
    backgroundColor: "white",
    padding: 20,
    borderRadius: 10,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  resultTitle: {
    fontSize: 18,
    fontWeight: "bold",
    marginBottom: 15,
    textAlign: "center",
  },
  photo: {
    width: 150,
    height: 200,
    alignSelf: "center",
    marginBottom: 20,
    borderRadius: 8,
  },
  dataRow: {
    flexDirection: "row",
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  dataLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
    color: "#666",
  },
  dataValue: {
    flex: 2,
    fontSize: 14,
    color: "#333",
  },
});

export default PassportReaderComponent;
