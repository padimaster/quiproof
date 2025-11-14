import React, { useState } from 'react';
import {
    Dimensions,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import { ProofDataField } from './data-selection';

const { width } = Dimensions.get('window');

interface MessagePreviewProps {
  selectedFields: ProofDataField[];
  documentType: 'passport' | 'id_card';
  passportData: any;
  onCopy: () => void;
  onGenerate: () => void;
}

export function MessagePreview({
  selectedFields,
  documentType,
  passportData,
  onCopy,
  onGenerate,
}: MessagePreviewProps) {
  const [expandedSections, setExpandedSections] = useState<Set<string>>(
    new Set(['overview', 'selected_data']),
  );

  const toggleSection = (section: string) => {
    setExpandedSections((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(section)) {
        newSet.delete(section);
      } else {
        newSet.add(section);
      }
      return newSet;
    });
  };

  const generateProofMessage = () => {
    const message: any = {
      document_type: documentType,
      timestamp: new Date().toISOString(),
      proof_request: {
        selected_fields: selectedFields.map((field) => ({
          id: field.id,
          label: field.label,
          category: field.category,
        })),
        data: {} as any,
      },
      cryptographic_data: {
        dg1_raw_bytes: null as string | null,
        sod_raw_bytes: null as string | null,
        certificate: null as string | null,
        certificates: [] as string[],
        data_group_hashes: {} as Record<string, string>,
        signature_algorithm: null as string | null,
        digest_algorithm: null as string | null,
        econtent: null as string | null,
      },
    };

    // Add selected field values
    selectedFields.forEach((field) => {
      if (field.value) {
        message.proof_request.data[field.id] = field.value;
      }
    });

    // Add cryptographic data for proof generation
    if (passportData) {
      // DG1 raw bytes (base64)
      if (passportData.dg1Base64) {
        message.cryptographic_data.dg1_raw_bytes = passportData.dg1Base64;
      }

      // SOD raw bytes (base64)
      if (passportData.sodBase64) {
        message.cryptographic_data.sod_raw_bytes = passportData.sodBase64;
      }

      // Certificate data
      if (passportData.certificate) {
        message.cryptographic_data.certificate = passportData.certificate;
      }

      if (passportData.certificates && Array.isArray(passportData.certificates)) {
        message.cryptographic_data.certificates = passportData.certificates;
      }

      // Data group hashes
      if (passportData.dataGroupHashes) {
        message.cryptographic_data.data_group_hashes = passportData.dataGroupHashes;
      }

      // Signature and digest algorithms
      if (passportData.signatureAlgorithm) {
        message.cryptographic_data.signature_algorithm = passportData.signatureAlgorithm;
      }

      if (passportData.digestAlgorithm) {
        message.cryptographic_data.digest_algorithm = passportData.digestAlgorithm;
      }

      // eContent for signature verification
      if (passportData.eContent) {
        message.cryptographic_data.econtent = passportData.eContent;
      }
    }

    return JSON.stringify(message, null, 2);
  };

  const proofMessage = generateProofMessage();

  const formatBytes = (bytes: string, maxLength: number = 100) => {
    if (!bytes) return 'N/A';
    if (bytes.length <= maxLength) return bytes;
    return bytes.substring(0, maxLength) + '...';
  };

  const getDataSize = (data: string | null | undefined): string => {
    if (!data) return '0 bytes';
    const sizeInBytes = Math.ceil((data.length * 3) / 4); // Approximate base64 to bytes
    if (sizeInBytes < 1024) return `${sizeInBytes} bytes`;
    return `${(sizeInBytes / 1024).toFixed(2)} KB`;
  };

  const SectionHeader = ({
    title,
    section,
    hasData,
  }: {
    title: string;
    section: string;
    hasData: boolean;
  }) => (
    <TouchableOpacity
      style={styles.sectionHeader}
      onPress={() => toggleSection(section)}
      activeOpacity={0.7}
    >
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.sectionHeaderRight}>
        {hasData && (
          <View style={styles.dataIndicator}>
            <Text style={styles.dataIndicatorText}>✓</Text>
          </View>
        )}
        <Text style={styles.expandIcon}>
          {expandedSections.has(section) ? '▼' : '▶'}
        </Text>
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Proof Request to Verifier</Text>
        <Text style={styles.subtitle}>
          Complete data package being sent to the verifier for zero-knowledge
          proof generation
        </Text>
      </View>

      <View style={styles.infoCard}>
        <Text style={styles.infoTitle}>Request Summary</Text>
        <Text style={styles.infoText}>
          {selectedFields.length} selected field{selectedFields.length !== 1 ? 's' : ''} •{' '}
          {passportData?.dg1Base64 ? 'DG1' : ''}
          {passportData?.dg1Base64 && passportData?.sodBase64 ? ' + ' : ''}
          {passportData?.sodBase64 ? 'SOD' : ''}
          {passportData?.certificate ? ' + Certificate' : ''}
        </Text>
      </View>

      {/* Overview Section */}
      <View style={styles.sectionCard}>
        <SectionHeader
          title="1. Proof Request Overview"
          section="overview"
          hasData={true}
        />
        {expandedSections.has('overview') && (
          <View style={styles.sectionContent}>
            <View style={styles.dataRow}>
              <Text style={styles.dataLabel}>Document Type:</Text>
              <Text style={styles.dataValue}>{documentType}</Text>
            </View>
            <View style={styles.dataRow}>
              <Text style={styles.dataLabel}>Timestamp:</Text>
              <Text style={styles.dataValue}>
                {new Date().toISOString()}
              </Text>
            </View>
            <View style={styles.dataRow}>
              <Text style={styles.dataLabel}>Selected Fields:</Text>
              <Text style={styles.dataValue}>{selectedFields.length}</Text>
            </View>
          </View>
        )}
      </View>

      {/* Selected Data Section */}
      <View style={styles.sectionCard}>
        <SectionHeader
          title="2. Selected Data Fields"
          section="selected_data"
          hasData={selectedFields.length > 0}
        />
        {expandedSections.has('selected_data') && (
          <View style={styles.sectionContent}>
            {selectedFields.length === 0 ? (
              <Text style={styles.emptyText}>No fields selected</Text>
            ) : (
              selectedFields.map((field) => (
                <View key={field.id} style={styles.fieldItem}>
                  <Text style={styles.fieldLabel}>{field.label}:</Text>
                  <Text style={styles.fieldValue} numberOfLines={2}>
                    {field.value || 'N/A'}
                  </Text>
                </View>
              ))
            )}
          </View>
        )}
      </View>

      {/* Cryptographic Data Section */}
      <View style={styles.sectionCard}>
        <SectionHeader
          title="3. Cryptographic Data (Raw Bytes)"
          section="crypto_data"
          hasData={
            !!(passportData?.dg1Base64 || passportData?.sodBase64 || passportData?.certificate)
          }
        />
        {expandedSections.has('crypto_data') && (
          <View style={styles.sectionContent}>
            {/* DG1 Raw Bytes */}
            <View style={styles.cryptoItem}>
              <View style={styles.cryptoHeader}>
                <Text style={styles.cryptoLabel}>DG1 Raw Bytes (Base64)</Text>
                <Text style={styles.cryptoSize}>
                  {getDataSize(passportData?.dg1Base64)}
                </Text>
              </View>
              {passportData?.dg1Base64 ? (
                <ScrollView
                  style={styles.bytesContainer}
                  horizontal
                  showsHorizontalScrollIndicator={true}
                >
                  <Text style={styles.bytesText}>
                    {formatBytes(passportData.dg1Base64, 200)}
                  </Text>
                </ScrollView>
              ) : (
                <Text style={styles.emptyText}>Not available</Text>
              )}
            </View>

            {/* SOD Raw Bytes */}
            <View style={styles.cryptoItem}>
              <View style={styles.cryptoHeader}>
                <Text style={styles.cryptoLabel}>SOD Raw Bytes (Base64)</Text>
                <Text style={styles.cryptoSize}>
                  {getDataSize(passportData?.sodBase64)}
                </Text>
              </View>
              {passportData?.sodBase64 ? (
                <ScrollView
                  style={styles.bytesContainer}
                  horizontal
                  showsHorizontalScrollIndicator={true}
                >
                  <Text style={styles.bytesText}>
                    {formatBytes(passportData.sodBase64, 200)}
                  </Text>
                </ScrollView>
              ) : (
                <Text style={styles.emptyText}>Not available</Text>
              )}
            </View>

            {/* Certificate */}
            <View style={styles.cryptoItem}>
              <View style={styles.cryptoHeader}>
                <Text style={styles.cryptoLabel}>Document Signing Certificate</Text>
                <Text style={styles.cryptoSize}>
                  {getDataSize(passportData?.certificate)}
                </Text>
              </View>
              {passportData?.certificate ? (
                <ScrollView
                  style={styles.bytesContainer}
                  horizontal
                  showsHorizontalScrollIndicator={true}
                >
                  <Text style={styles.bytesText}>
                    {formatBytes(passportData.certificate, 200)}
                  </Text>
                </ScrollView>
              ) : (
                <Text style={styles.emptyText}>Not available</Text>
              )}
            </View>

            {/* Additional Certificates */}
            {passportData?.certificates &&
              Array.isArray(passportData.certificates) &&
              passportData.certificates.length > 0 && (
                <View style={styles.cryptoItem}>
                  <Text style={styles.cryptoLabel}>
                    Certificate Chain ({passportData.certificates.length} certificates)
                  </Text>
                  {passportData.certificates.map((cert: string, index: number) => (
                    <View key={index} style={styles.certItem}>
                      <Text style={styles.certIndex}>Certificate {index + 1}:</Text>
                      <ScrollView
                        style={styles.bytesContainer}
                        horizontal
                        showsHorizontalScrollIndicator={true}
                      >
                        <Text style={styles.bytesText}>
                          {formatBytes(cert, 150)}
                        </Text>
                      </ScrollView>
                    </View>
                  ))}
                </View>
              )}

            {/* Data Group Hashes */}
            {passportData?.dataGroupHashes &&
              Object.keys(passportData.dataGroupHashes).length > 0 && (
                <View style={styles.cryptoItem}>
                  <Text style={styles.cryptoLabel}>Data Group Hashes</Text>
                  {Object.entries(passportData.dataGroupHashes).map(
                    ([dgNumber, hash]) => (
                      <View key={dgNumber} style={styles.hashItem}>
                        <Text style={styles.hashLabel}>DG{dgNumber}:</Text>
                        <Text style={styles.hashValue} numberOfLines={1}>
                          {formatBytes(hash as string, 80)}
                        </Text>
                      </View>
                    ),
                  )}
                </View>
              )}

            {/* Algorithms */}
            <View style={styles.cryptoItem}>
              <Text style={styles.cryptoLabel}>Algorithms</Text>
              <View style={styles.dataRow}>
                <Text style={styles.dataLabel}>Signature:</Text>
                <Text style={styles.dataValue}>
                  {passportData?.signatureAlgorithm || 'N/A'}
                </Text>
              </View>
              <View style={styles.dataRow}>
                <Text style={styles.dataLabel}>Digest:</Text>
                <Text style={styles.dataValue}>
                  {passportData?.digestAlgorithm || 'N/A'}
                </Text>
              </View>
            </View>

            {/* eContent */}
            {passportData?.eContent && (
              <View style={styles.cryptoItem}>
                <View style={styles.cryptoHeader}>
                  <Text style={styles.cryptoLabel}>SOD eContent (Base64)</Text>
                  <Text style={styles.cryptoSize}>
                    {getDataSize(passportData.eContent)}
                  </Text>
                </View>
                <ScrollView
                  style={styles.bytesContainer}
                  horizontal
                  showsHorizontalScrollIndicator={true}
                >
                  <Text style={styles.bytesText}>
                    {formatBytes(passportData.eContent, 200)}
                  </Text>
                </ScrollView>
              </View>
            )}
          </View>
        )}
      </View>

      {/* Complete JSON Message */}
      <View style={styles.sectionCard}>
        <SectionHeader
          title="4. Complete JSON Message"
          section="json_message"
          hasData={true}
        />
        {expandedSections.has('json_message') && (
          <View style={styles.sectionContent}>
            <View style={styles.messageHeader}>
              <Text style={styles.messageTitle}>Full Request Payload</Text>
              <TouchableOpacity
                style={styles.copyButton}
                onPress={onCopy}
                activeOpacity={0.7}
              >
                <Text style={styles.copyButtonText}>Copy</Text>
              </TouchableOpacity>
            </View>
            <ScrollView
              style={styles.messageScroll}
              contentContainerStyle={styles.messageContent}
            >
              <Text style={styles.messageText}>{proofMessage}</Text>
            </ScrollView>
          </View>
        )}
      </View>

      <TouchableOpacity
        style={[
          styles.generateButton,
          selectedFields.length === 0 && styles.generateButtonDisabled,
        ]}
        onPress={onGenerate}
        disabled={selectedFields.length === 0}
        activeOpacity={0.7}
      >
        <Text style={styles.generateButtonText}>
          Send to Verifier for Proof Generation
        </Text>
      </TouchableOpacity>

      <View style={styles.noteCard}>
        <Text style={styles.noteTitle}>ℹ️ About This Request</Text>
        <Text style={styles.noteText}>
          This request includes both the selected data fields and the complete
          cryptographic proof data (DG1, SOD, certificates). The verifier will use
          this information to generate a zero-knowledge proof that validates your
          document without revealing sensitive information.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
    padding: Math.min(width * 0.05, 20),
  },
  header: {
    marginBottom: 20,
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
    lineHeight: 22,
  },
  infoCard: {
    backgroundColor: '#E3F2FD',
    padding: 16,
    borderRadius: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#2196F3',
  },
  infoTitle: {
    fontSize: Math.min(width * 0.045, 18),
    fontWeight: '600',
    color: '#1976D2',
    marginBottom: 4,
  },
  infoText: {
    fontSize: Math.min(width * 0.04, 16),
    color: '#1976D2',
  },
  sectionCard: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
    overflow: 'hidden',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  sectionHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    fontSize: Math.min(width * 0.04, 16),
    fontWeight: '600',
    color: '#333',
  },
  dataIndicator: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#4CAF50',
    justifyContent: 'center',
    alignItems: 'center',
  },
  dataIndicatorText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: 'bold',
  },
  expandIcon: {
    fontSize: 12,
    color: '#666',
  },
  sectionContent: {
    padding: 16,
  },
  dataRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  dataLabel: {
    fontSize: Math.min(width * 0.035, 14),
    color: '#666',
    fontWeight: '600',
  },
  dataValue: {
    fontSize: Math.min(width * 0.035, 14),
    color: '#333',
    flex: 1,
    textAlign: 'right',
  },
  fieldItem: {
    marginBottom: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  fieldLabel: {
    fontSize: Math.min(width * 0.04, 16),
    fontWeight: '600',
    color: '#333',
    marginBottom: 4,
  },
  fieldValue: {
    fontSize: Math.min(width * 0.035, 14),
    color: '#666',
  },
  cryptoItem: {
    marginBottom: 16,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  cryptoHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  cryptoLabel: {
    fontSize: Math.min(width * 0.04, 16),
    fontWeight: '600',
    color: '#333',
    flex: 1,
  },
  cryptoSize: {
    fontSize: Math.min(width * 0.032, 13),
    color: '#666',
    fontStyle: 'italic',
  },
  bytesContainer: {
    backgroundColor: '#F5F5F5',
    borderRadius: 6,
    padding: 8,
    maxHeight: 60,
  },
  bytesText: {
    fontSize: Math.min(width * 0.03, 12),
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    color: '#333',
  },
  certItem: {
    marginTop: 8,
  },
  certIndex: {
    fontSize: Math.min(width * 0.035, 14),
    fontWeight: '600',
    color: '#666',
    marginBottom: 4,
  },
  hashItem: {
    flexDirection: 'row',
    marginTop: 4,
  },
  hashLabel: {
    fontSize: Math.min(width * 0.035, 14),
    fontWeight: '600',
    color: '#666',
    width: 50,
  },
  hashValue: {
    fontSize: Math.min(width * 0.032, 13),
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    color: '#333',
    flex: 1,
  },
  emptyText: {
    fontSize: Math.min(width * 0.035, 14),
    color: '#999',
    fontStyle: 'italic',
  },
  messageHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  messageTitle: {
    fontSize: Math.min(width * 0.04, 16),
    fontWeight: '600',
    color: '#333',
  },
  copyButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: '#F5F5F5',
  },
  copyButtonText: {
    fontSize: Math.min(width * 0.035, 14),
    fontWeight: '600',
    color: '#007AFF',
  },
  messageScroll: {
    maxHeight: 400,
    backgroundColor: '#F5F5F5',
    borderRadius: 6,
  },
  messageContent: {
    padding: 12,
  },
  messageText: {
    fontSize: Math.min(width * 0.03, 12),
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    color: '#333',
    lineHeight: 18,
  },
  generateButton: {
    backgroundColor: '#9C27B0',
    padding: Math.min(width * 0.04, 16),
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 16,
    shadowColor: '#9C27B0',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  generateButtonDisabled: {
    backgroundColor: '#CCC',
    opacity: 0.6,
  },
  generateButtonText: {
    color: '#FFF',
    fontSize: Math.min(width * 0.045, 18),
    fontWeight: '600',
  },
  noteCard: {
    backgroundColor: '#FFF3E0',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FF9800',
  },
  noteTitle: {
    fontSize: Math.min(width * 0.04, 16),
    fontWeight: '600',
    color: '#F57C00',
    marginBottom: 8,
  },
  noteText: {
    fontSize: Math.min(width * 0.035, 14),
    color: '#E65100',
    lineHeight: 20,
  },
});
