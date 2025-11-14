import React from 'react';
import {
    Dimensions,
    Image,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import { DocumentType } from './types';

const { width } = Dimensions.get('window');

interface SuccessScreenProps {
  documentType: DocumentType;
  passportData: any;
  onReset: () => void;
}

export function SuccessScreen({
  documentType,
  passportData,
  onReset,
}: SuccessScreenProps) {
  const fullName =
    passportData.primaryIdentifier && passportData.secondaryIdentifier
      ? `${passportData.primaryIdentifier} ${passportData.secondaryIdentifier}`
      : 'N/A';

  const isVerified = passportData.passiveAuth?.success === true;
  const documentName = documentType === 'id_card' ? 'ID Card' : 'Passport';

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Success Header */}
        <View style={styles.header}>
          <View
            style={[
              styles.successIcon,
              isVerified ? styles.successIconVerified : styles.successIconWarning,
            ]}
          >
            <Text style={styles.successIconText}>
              {isVerified ? '✓' : '⚠'}
            </Text>
          </View>
          <Text style={styles.title}>
            {isVerified ? 'Scan Successful' : 'Scan Complete'}
          </Text>
          <Text style={styles.subtitle}>
            {documentName} data read successfully
          </Text>
        </View>

        {/* Photo */}
        {passportData.photo && (
          <View style={styles.photoSection}>
            <Image
              source={{
                uri: `data:${passportData.photo.mimeType};base64,${passportData.photo.base64}`,
              }}
              style={styles.documentPhoto}
              resizeMode="contain"
            />
          </View>
        )}

        {/* Personal Information */}
        <View style={styles.infoCard}>
          <Text style={styles.infoCardTitle}>Personal Information</Text>

          <InfoRow label="Name" value={fullName} />
          <InfoRow
            label="Document Number"
            value={passportData.documentNumber || 'N/A'}
          />
          <InfoRow
            label="Date of Birth"
            value={passportData.dateOfBirth || 'N/A'}
          />
          <InfoRow
            label="Date of Expiry"
            value={passportData.dateOfExpiry || 'N/A'}
          />
          <InfoRow
            label="Nationality"
            value={passportData.nationality || 'N/A'}
          />
          <InfoRow label="Gender" value={passportData.gender || 'N/A'} />
        </View>

        {/* Verification Status */}
        {passportData.passiveAuth && (
          <View
            style={[
              styles.verificationCard,
              isVerified
                ? styles.verificationCardSuccess
                : styles.verificationCardWarning,
            ]}
          >
            <Text style={styles.verificationTitle}>
              {isVerified ? '✓ Document Verified' : '⚠ Verification Warning'}
            </Text>
            <Text style={styles.verificationText}>
              {isVerified
                ? 'The document has been verified and is authentic.'
                : 'Some verification checks could not be completed. Please verify the document manually.'}
            </Text>
          </View>
        )}

        {/* Action Button */}
        <TouchableOpacity
          style={styles.resetButton}
          onPress={onReset}
          activeOpacity={0.7}
        >
          <Text style={styles.resetButtonText}>Scan Another Document</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: Math.min(width * 0.05, 20),
    paddingBottom: 40,
  },
  header: {
    alignItems: 'center',
    marginTop: Math.min(width * 0.05, 20),
    marginBottom: 32,
  },
  successIcon: {
    width: Math.min(width * 0.2, 80),
    height: Math.min(width * 0.2, 80),
    borderRadius: Math.min(width * 0.1, 40),
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  successIconVerified: {
    backgroundColor: '#4CAF50',
  },
  successIconWarning: {
    backgroundColor: '#FF9800',
  },
  successIconText: {
    fontSize: Math.min(width * 0.12, 48),
    color: '#FFF',
    fontWeight: 'bold',
  },
  title: {
    fontSize: Math.min(width * 0.07, 28),
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: Math.min(width * 0.04, 16),
    color: '#666',
    textAlign: 'center',
  },
  photoSection: {
    alignItems: 'center',
    marginBottom: 24,
  },
  documentPhoto: {
    width: Math.min(width * 0.5, 200),
    height: Math.min(width * 0.625, 250),
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#DDD',
    backgroundColor: '#FFF',
  },
  infoCard: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: Math.min(width * 0.05, 20),
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
  },
  infoCardTitle: {
    fontSize: Math.min(width * 0.045, 18),
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 16,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  infoLabel: {
    fontSize: Math.min(width * 0.035, 14),
    color: '#666',
    fontWeight: '600',
    flex: 1,
  },
  infoValue: {
    fontSize: Math.min(width * 0.035, 14),
    color: '#333',
    flex: 1,
    textAlign: 'right',
  },
  verificationCard: {
    borderRadius: 16,
    padding: Math.min(width * 0.05, 20),
    marginBottom: 24,
  },
  verificationCardSuccess: {
    backgroundColor: '#E8F5E9',
    borderWidth: 2,
    borderColor: '#4CAF50',
  },
  verificationCardWarning: {
    backgroundColor: '#FFF3E0',
    borderWidth: 2,
    borderColor: '#FF9800',
  },
  verificationTitle: {
    fontSize: Math.min(width * 0.045, 18),
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 8,
  },
  verificationText: {
    fontSize: Math.min(width * 0.035, 14),
    color: '#666',
    lineHeight: 20,
  },
  resetButton: {
    backgroundColor: '#007AFF',
    padding: Math.min(width * 0.04, 16),
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 8,
    shadowColor: '#007AFF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  resetButtonText: {
    color: '#FFF',
    fontSize: Math.min(width * 0.045, 18),
    fontWeight: '600',
  },
});

