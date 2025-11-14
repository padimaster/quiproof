import React from 'react';
import {
    Dimensions,
    StyleSheet,
    Switch,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';

const { width } = Dimensions.get('window');

export interface ProofDataField {
  id: string;
  label: string;
  description: string;
  value: string | null;
  category: 'identity' | 'document' | 'verification';
}

interface DataSelectionProps {
  fields: ProofDataField[];
  selectedFields: Set<string>;
  onToggleField: (fieldId: string) => void;
  onSelectAll: () => void;
  onDeselectAll: () => void;
}

export function DataSelection({
  fields,
  selectedFields,
  onToggleField,
  onSelectAll,
  onDeselectAll,
}: DataSelectionProps) {
  const identityFields = fields.filter((f) => f.category === 'identity');
  const documentFields = fields.filter((f) => f.category === 'document');
  const verificationFields = fields.filter((f) => f.category === 'verification');

  const allSelected = fields.length > 0 && selectedFields.size === fields.length;
  const someSelected = selectedFields.size > 0 && selectedFields.size < fields.length;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Select Data for Proof</Text>
        <Text style={styles.subtitle}>
          Choose which information to include in your zero-knowledge proof
        </Text>
      </View>

      <View style={styles.actions}>
        <TouchableOpacity
          style={[styles.actionButton, allSelected && styles.actionButtonActive]}
          onPress={onSelectAll}
          activeOpacity={0.7}
        >
          <Text
            style={[
              styles.actionButtonText,
              allSelected && styles.actionButtonTextActive,
            ]}
          >
            Select All
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.actionButton, !someSelected && styles.actionButtonActive]}
          onPress={onDeselectAll}
          activeOpacity={0.7}
        >
          <Text
            style={[
              styles.actionButtonText,
              !someSelected && styles.actionButtonTextActive,
            ]}
          >
            Deselect All
          </Text>
        </TouchableOpacity>
      </View>

      {/* Identity Information */}
      {identityFields.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Identity Information</Text>
          {identityFields.map((field) => (
            <FieldItem
              key={field.id}
              field={field}
              isSelected={selectedFields.has(field.id)}
              onToggle={() => onToggleField(field.id)}
            />
          ))}
        </View>
      )}

      {/* Document Information */}
      {documentFields.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Document Information</Text>
          {documentFields.map((field) => (
            <FieldItem
              key={field.id}
              field={field}
              isSelected={selectedFields.has(field.id)}
              onToggle={() => onToggleField(field.id)}
            />
          ))}
        </View>
      )}

      {/* Verification Information */}
      {verificationFields.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Verification Data</Text>
          {verificationFields.map((field) => (
            <FieldItem
              key={field.id}
              field={field}
              isSelected={selectedFields.has(field.id)}
              onToggle={() => onToggleField(field.id)}
            />
          ))}
        </View>
      )}
    </View>
  );
}

function FieldItem({
  field,
  isSelected,
  onToggle,
}: {
  field: ProofDataField;
  isSelected: boolean;
  onToggle: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.fieldItem, isSelected && styles.fieldItemSelected]}
      onPress={onToggle}
      activeOpacity={0.7}
    >
      <View style={styles.fieldContent}>
        <Text style={styles.fieldLabel}>{field.label}</Text>
        {field.description && (
          <Text style={styles.fieldDescription}>{field.description}</Text>
        )}
        {field.value && (
          <Text style={styles.fieldValue} numberOfLines={1}>
            {field.value}
          </Text>
        )}
      </View>
      <Switch
        value={isSelected}
        onValueChange={onToggle}
        trackColor={{ false: '#E0E0E0', true: '#4CAF50' }}
        thumbColor={isSelected ? '#FFF' : '#F4F3F4'}
      />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  header: {
    padding: Math.min(width * 0.05, 20),
    paddingBottom: 16,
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
  actions: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: Math.min(width * 0.05, 20),
    marginBottom: 16,
  },
  actionButton: {
    flex: 1,
    padding: 12,
    borderRadius: 8,
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#E0E0E0',
    alignItems: 'center',
  },
  actionButtonActive: {
    backgroundColor: '#007AFF',
    borderColor: '#007AFF',
  },
  actionButtonText: {
    fontSize: Math.min(width * 0.04, 16),
    fontWeight: '600',
    color: '#333',
  },
  actionButtonTextActive: {
    color: '#FFF',
  },
  section: {
    marginBottom: 24,
    paddingHorizontal: Math.min(width * 0.05, 20),
  },
  sectionTitle: {
    fontSize: Math.min(width * 0.045, 18),
    fontWeight: '600',
    color: '#333',
    marginBottom: 12,
  },
  fieldItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
    borderWidth: 2,
    borderColor: 'transparent',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  fieldItemSelected: {
    borderColor: '#4CAF50',
    backgroundColor: '#F1F8F4',
  },
  fieldContent: {
    flex: 1,
    marginRight: 12,
  },
  fieldLabel: {
    fontSize: Math.min(width * 0.04, 16),
    fontWeight: '600',
    color: '#333',
    marginBottom: 4,
  },
  fieldDescription: {
    fontSize: Math.min(width * 0.035, 14),
    color: '#666',
    marginBottom: 4,
  },
  fieldValue: {
    fontSize: Math.min(width * 0.035, 14),
    color: '#999',
    fontStyle: 'italic',
  },
});

