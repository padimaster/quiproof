import React from 'react';
import {
    ActivityIndicator,
    Dimensions,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import { DocumentType } from './types';

const { width } = Dimensions.get('window');

interface ScanningScreenProps {
  documentType: DocumentType;
  isScanning: boolean;
  progress: string;
  onStartScan: () => void;
  canStartScan: boolean;
}

export function ScanningScreen({
  documentType,
  isScanning,
  progress,
  onStartScan,
  canStartScan,
}: ScanningScreenProps) {
  const documentName = documentType === 'id_card' ? 'ID card' : 'passport';

  return (
    <View style={styles.container}>
      <View style={styles.content}>
        <View style={styles.iconContainer}>
          <View style={styles.nfcIcon}>
            <Text style={styles.nfcIconText}>NFC</Text>
          </View>
        </View>

        <Text style={styles.title}>Hold Scanning</Text>
        <Text style={styles.subtitle}>
          Keep your {documentName} steady against the back of your phone
        </Text>

        {isScanning ? (
          <>
            <ActivityIndicator
              size="large"
              color="#007AFF"
              style={styles.spinner}
            />
            {progress && (
              <Text style={styles.progressText}>{progress}</Text>
            )}
          </>
        ) : (
          <TouchableOpacity
            style={[
              styles.button,
              !canStartScan && styles.buttonDisabled,
            ]}
            onPress={onStartScan}
            disabled={!canStartScan}
            activeOpacity={0.7}
          >
            <Text style={styles.buttonText}>Start Scan</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Math.min(width * 0.1, 40),
  },
  iconContainer: {
    marginBottom: 40,
  },
  nfcIcon: {
    width: Math.min(width * 0.3, 120),
    height: Math.min(width * 0.3, 120),
    borderRadius: Math.min(width * 0.15, 60),
    backgroundColor: '#007AFF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#007AFF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  nfcIconText: {
    fontSize: Math.min(width * 0.08, 32),
    fontWeight: 'bold',
    color: '#FFF',
  },
  title: {
    fontSize: Math.min(width * 0.07, 28),
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 12,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: Math.min(width * 0.04, 16),
    color: '#666',
    textAlign: 'center',
    marginBottom: 40,
    paddingHorizontal: 20,
    lineHeight: 24,
  },
  spinner: {
    marginTop: 20,
  },
  progressText: {
    fontSize: Math.min(width * 0.035, 14),
    color: '#666',
    marginTop: 20,
    textAlign: 'center',
    paddingHorizontal: 20,
  },
  button: {
    backgroundColor: '#007AFF',
    paddingHorizontal: 48,
    paddingVertical: Math.min(width * 0.04, 16),
    borderRadius: 12,
    minWidth: Math.min(width * 0.5, 200),
    alignItems: 'center',
    shadowColor: '#007AFF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  buttonDisabled: {
    backgroundColor: '#CCC',
    opacity: 0.6,
  },
  buttonText: {
    color: '#FFF',
    fontSize: Math.min(width * 0.045, 18),
    fontWeight: '600',
  },
});

