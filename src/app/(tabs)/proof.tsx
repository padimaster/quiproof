import { DataSelection, ProofDataField } from '@/components/proof/data-selection';
import { MessagePreview } from '@/components/proof/message-preview';
import { retrievePassportData, StoredPassportData } from '@/utils/passport-storage';
import React, { useCallback, useEffect, useState } from 'react';
import {
    Alert,
    Clipboard,
    Dimensions,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from 'react-native';

const { width } = Dimensions.get('window');

type ProofStep = 'selection' | 'preview';

export default function ProofScreen() {
  const [step, setStep] = useState<ProofStep>('selection');
  const [passportData, setPassportData] = useState<StoredPassportData | null>(null);
  const [fields, setFields] = useState<ProofDataField[]>([]);
  const [selectedFields, setSelectedFields] = useState<Set<string>>(new Set());

  useEffect(() => {
    loadPassportData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadPassportData = async () => {
    try {
      const data = await retrievePassportData();
      if (data) {
        setPassportData(data);
        initializeFields(data);
      } else {
        Alert.alert(
          'No Document Data',
          'Please scan a document first before generating a proof.',
          [{ text: 'OK' }],
        );
      }
    } catch (error) {
      console.error('Error loading passport data:', error);
      Alert.alert('Error', 'Failed to load document data.');
    }
  };

  const initializeFields = (data: StoredPassportData) => {
    const { passportData: pd } = data;
    const fullName =
      pd.primaryIdentifier && pd.secondaryIdentifier
        ? `${pd.primaryIdentifier} ${pd.secondaryIdentifier}`
        : null;

    const newFields: ProofDataField[] = [
      // Identity Information
      {
        id: 'full_name',
        label: 'Full Name',
        description: 'Complete name from document',
        value: fullName,
        category: 'identity',
      },
      {
        id: 'date_of_birth',
        label: 'Date of Birth',
        description: 'Birth date in YYYY-MM-DD format',
        value: pd.dateOfBirth || null,
        category: 'identity',
      },
      {
        id: 'nationality',
        label: 'Nationality',
        description: 'Country of nationality',
        value: pd.nationality || null,
        category: 'identity',
      },
      {
        id: 'gender',
        label: 'Gender',
        description: 'Gender identifier',
        value: pd.gender || null,
        category: 'identity',
      },
      // Document Information
      {
        id: 'document_number',
        label: 'Document Number',
        description: 'Unique document identifier',
        value: pd.documentNumber || null,
        category: 'document',
      },
      {
        id: 'date_of_expiry',
        label: 'Date of Expiry',
        description: 'Document expiration date',
        value: pd.dateOfExpiry || null,
        category: 'document',
      },
      {
        id: 'issuing_state',
        label: 'Issuing State',
        description: 'Country that issued the document',
        value: pd.issuingState || null,
        category: 'document',
      },
      {
        id: 'document_code',
        label: 'Document Code',
        description: 'Type of document (P, I, etc.)',
        value: pd.documentCode || null,
        category: 'document',
      },
    ];

    // Add verification data if available
    if (pd.passiveAuth) {
      newFields.push({
        id: 'verification_status',
        label: 'Verification Status',
        description: 'Document authenticity verification',
        value: pd.passiveAuth.success ? 'Verified' : 'Not Verified',
        category: 'verification',
      });
    }

    // Add DG1 and SOD if available (for cryptographic proof)
    if (pd.dg1Base64) {
      newFields.push({
        id: 'dg1_data',
        label: 'DG1 Data (Base64)',
        description: 'Machine Readable Zone data for proof',
        value: pd.dg1Base64.substring(0, 50) + '...',
        category: 'verification',
      });
    }

    if (pd.sodBase64) {
      newFields.push({
        id: 'sod_data',
        label: 'SOD Data (Base64)',
        description: 'Security Object Document for authenticity',
        value: pd.sodBase64.substring(0, 50) + '...',
        category: 'verification',
      });
    }

    // Filter out fields with no value
    const availableFields = newFields.filter((f) => f.value !== null);
    setFields(availableFields);
  };

  const handleToggleField = useCallback((fieldId: string) => {
    setSelectedFields((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(fieldId)) {
        newSet.delete(fieldId);
      } else {
        newSet.add(fieldId);
      }
      return newSet;
    });
  }, []);

  const handleSelectAll = useCallback(() => {
    setSelectedFields(new Set(fields.map((f) => f.id)));
  }, [fields]);

  const handleDeselectAll = useCallback(() => {
    setSelectedFields(new Set());
  }, []);

  const handleContinue = () => {
    if (selectedFields.size === 0) {
      Alert.alert('No Fields Selected', 'Please select at least one field to include in the proof.');
      return;
    }
    setStep('preview');
  };

  const handleCopy = useCallback(() => {
    const selectedFieldsData = fields.filter((f) => selectedFields.has(f.id));
    const pd = passportData?.passportData;
    
    const message: any = {
      document_type: passportData?.documentType || 'passport',
      timestamp: new Date().toISOString(),
      proof_request: {
        selected_fields: selectedFieldsData.map((field) => ({
          id: field.id,
          label: field.label,
          category: field.category,
        })),
        data: {} as any,
      },
      cryptographic_data: {
        dg1_raw_bytes: pd?.dg1Base64 || null,
        sod_raw_bytes: pd?.sodBase64 || null,
        certificate: pd?.certificate || null,
        certificates: pd?.certificates || [],
        data_group_hashes: pd?.dataGroupHashes || {},
        signature_algorithm: pd?.signatureAlgorithm || null,
        digest_algorithm: pd?.digestAlgorithm || null,
        econtent: pd?.eContent || null,
      },
    };

    selectedFieldsData.forEach((field) => {
      if (field.value) {
        message.proof_request.data[field.id] = field.value;
      }
    });

    const messageText = JSON.stringify(message, null, 2);
    
    Clipboard.setString(messageText);
    Alert.alert('Copied', 'Complete proof request copied to clipboard!');
  }, [fields, selectedFields, passportData]);

  const handleGenerate = useCallback(() => {
    const selectedFieldsData = fields.filter((f) => selectedFields.has(f.id));
    
    Alert.alert(
      'Proof Generation',
      `Ready to generate ZK proof with ${selectedFieldsData.length} selected field(s).\n\nThis message will be sent to the circuit to create the proof.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Generate',
          onPress: () => {
            // Here you would send the message to your proof generation service
            console.log('Generating proof with fields:', selectedFieldsData.map(f => f.id));
            Alert.alert('Success', 'Proof generation request sent to circuit!');
          },
        },
      ],
    );
  }, [fields, selectedFields]);

  const handleBack = () => {
    setStep('selection');
  };

  if (!passportData) {
    return (
      <View style={styles.container}>
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyTitle}>No Document Scanned</Text>
          <Text style={styles.emptyText}>
            Please scan a document first before generating a proof.
          </Text>
        </View>
      </View>
    );
  }

  const selectedFieldsData = fields.filter((f) => selectedFields.has(f.id));

  return (
    <View style={styles.container}>
      {step === 'selection' ? (
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <DataSelection
            fields={fields}
            selectedFields={selectedFields}
            onToggleField={handleToggleField}
            onSelectAll={handleSelectAll}
            onDeselectAll={handleDeselectAll}
          />
          <View style={styles.continueContainer}>
            <View
              style={[
                styles.continueButton,
                selectedFields.size === 0 && styles.continueButtonDisabled,
              ]}
            >
              <Text
                style={[
                  styles.continueButtonText,
                  selectedFields.size === 0 && styles.continueButtonTextDisabled,
                ]}
                onPress={handleContinue}
              >
                Continue to Preview ({selectedFields.size} selected)
              </Text>
            </View>
          </View>
        </ScrollView>
      ) : (
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <MessagePreview
            selectedFields={selectedFieldsData}
            documentType={passportData.documentType}
            passportData={passportData.passportData}
            onCopy={handleCopy}
            onGenerate={handleGenerate}
          />
          <View style={styles.backContainer}>
            <Text style={styles.backButton} onPress={handleBack}>
              ← Back to Selection
            </Text>
          </View>
        </ScrollView>
      )}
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
    paddingBottom: 40,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 40,
  },
  emptyTitle: {
    fontSize: Math.min(width * 0.07, 28),
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 12,
    textAlign: 'center',
  },
  emptyText: {
    fontSize: Math.min(width * 0.04, 16),
    color: '#666',
    textAlign: 'center',
    lineHeight: 22,
  },
  continueContainer: {
    padding: Math.min(width * 0.05, 20),
    paddingTop: 0,
  },
  continueButton: {
    backgroundColor: '#007AFF',
    padding: Math.min(width * 0.04, 16),
    borderRadius: 12,
    alignItems: 'center',
    shadowColor: '#007AFF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  continueButtonDisabled: {
    backgroundColor: '#CCC',
    opacity: 0.6,
  },
  continueButtonText: {
    color: '#FFF',
    fontSize: Math.min(width * 0.045, 18),
    fontWeight: '600',
  },
  continueButtonTextDisabled: {
    color: '#999',
  },
  backContainer: {
    padding: Math.min(width * 0.05, 20),
    alignItems: 'center',
  },
  backButton: {
    fontSize: Math.min(width * 0.04, 16),
    color: '#007AFF',
    fontWeight: '600',
  },
});
