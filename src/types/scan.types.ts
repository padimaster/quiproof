export enum DOCUMENT_TYPE {
  ID_CARD = "id_card",
  PASSPORT = "passport",
}

export interface PassportData {
  documentType: DOCUMENT_TYPE;
  mrz: string;
  dg1Hash: string;
  dg2Hash: string;
  dgPresents: any[];
  eContent: any;
  signedAttr: any;
  encryptedDigest: any;
}

export interface MRZInfo {
  documentNumber: string;
  dateOfBirth: string;
  dateOfExpiry: string;
  issuingCountry: string;
  documentType: string;
  validation?: MRZValidation;
}

export interface MRZValidation {
  format: boolean;
  passportNumberChecksum: boolean;
  dateOfBirthChecksum: boolean;
  dateOfExpiryChecksum: boolean;
  compositeChecksum: boolean;
  overall: boolean;
}

export type NFCScanOpts = {
  passportNumber: string;
  dateOfBirth: string;
  dateOfExpiry: string;
  canNumber?: string;
  skipPACE?: boolean;
  skipCA?: boolean;
  extendedMode?: boolean;
  usePacePolling?: boolean;
  sessionId: string;
  useCan?: boolean;
  userId?: string;
};

export type NFCScanResult = {
  passportData: PassportData;
};
