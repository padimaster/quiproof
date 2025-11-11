import {
  EmitterSubscription,
  NativeEventEmitter,
  NativeModule,
  NativeModules,
  Platform,
} from "react-native";

interface MRZData {
  documentCode: string;
  issuingState: string;
  primaryIdentifier: string;
  secondaryIdentifier: string;
  documentNumber: string;
  nationality: string;
  dateOfBirth: string;
  gender: string;
  dateOfExpiry: string;
}

interface PassportData {
  mrz: MRZData;
  photo?: string;
}

type PassportReaderEvent =
  | "onNFCReady"
  | "onNFCDetected"
  | "onNFCConnected"
  | "onBACSuccess"
  | "onDG1Read"
  | "onDG2Read"
  | "onReadComplete"
  | "onError";

interface PassportReaderNativeModule extends NativeModule {
  isNFCSupported(): Promise<boolean>;
  isNFCEnabled(): Promise<boolean>;
  startNFCReader(): Promise<boolean>;
  readPassport(
    documentNumber: string,
    dateOfBirth: string,
    dateOfExpiry: string
  ): Promise<PassportData>;
  cancelRead(): Promise<boolean>;
  addListener(eventType: string): void;
  removeListeners(count: number): void;
}

const { PassportReader: NativePassportReader } = NativeModules as {
  PassportReader?: PassportReaderNativeModule;
};

export class PassportReaderModule {
  private static readonly MRZ_DATE_REGEX = /^\d{6}$/;

  private readonly isAndroid: boolean = Platform.OS === "android";
  private readonly nativeModule?: PassportReaderNativeModule;
  private eventEmitter: NativeEventEmitter;
  private listeners: Map<PassportReaderEvent, Set<EmitterSubscription>> =
    new Map();

  constructor() {
    this.nativeModule = NativePassportReader;
    this.eventEmitter =
      this.isAndroid && this.nativeModule
        ? new NativeEventEmitter(this.nativeModule)
        : new NativeEventEmitter();

    if (this.isAndroid && !this.nativeModule) {
      console.warn(
        "[PassportReaderModule] PassportReader native module is unavailable. Did you forget to link the native module?"
      );
    }
  }

  /**
   * Check if NFC is supported on the device
   */
  async isNFCSupported(): Promise<boolean> {
    if (!this.isAndroid || !this.nativeModule) {
      return false;
    }
    return this.nativeModule.isNFCSupported();
  }

  /**
   * Check if NFC is enabled on the device
   */
  async isNFCEnabled(): Promise<boolean> {
    if (!this.isAndroid || !this.nativeModule) {
      return false;
    }
    return this.nativeModule.isNFCEnabled();
  }

  /**
   * Start the NFC reader
   */
  async startNFCReader(): Promise<boolean> {
    const module = this.ensureAndroidSupport();
    return module.startNFCReader();
  }

  /**
   * Read passport data using BAC (Basic Access Control)
   * @param documentNumber - The document number from MRZ
   * @param dateOfBirth - Date of birth in YYMMDD format
   * @param dateOfExpiry - Date of expiry in YYMMDD format
   */
  async readPassport(
    documentNumber: string,
    dateOfBirth: string,
    dateOfExpiry: string
  ): Promise<PassportData> {
    const module = this.ensureAndroidSupport();

    // Validate input formats
    if (
      !this.isValidMRZDate(dateOfBirth) ||
      !this.isValidMRZDate(dateOfExpiry)
    ) {
      throw new Error("Invalid date format. Use YYMMDD format");
    }

    const sanitizedDocumentNumber =
      PassportReaderModule.sanitizeDocumentNumber(documentNumber);

    if (!sanitizedDocumentNumber) {
      throw new Error("Invalid document number");
    }

    return module.readPassport(
      sanitizedDocumentNumber,
      dateOfBirth,
      dateOfExpiry
    );
  }

  /**
   * Cancel ongoing read operation
   */
  async cancelRead(): Promise<boolean> {
    if (!this.isAndroid || !this.nativeModule) {
      return false;
    }
    return this.nativeModule.cancelRead();
  }

  /**
   * Add event listener for passport reading events
   */
  addEventListener(
    eventType: PassportReaderEvent,
    callback: (data?: any) => void
  ): () => void {
    if (!this.isAndroid || !this.nativeModule) {
      return () => {};
    }

    const subscription = this.eventEmitter.addListener(eventType, callback);
    const subscriptions =
      this.listeners.get(eventType) ?? new Set<EmitterSubscription>();
    subscriptions.add(subscription);
    this.listeners.set(eventType, subscriptions);

    return () => {
      subscription.remove();
      subscriptions.delete(subscription);

      if (subscriptions.size === 0) {
        this.listeners.delete(eventType);
      }
    };
  }

  /**
   * Remove event listener
   */
  removeEventListener(eventType: PassportReaderEvent): void {
    const subscriptions = this.listeners.get(eventType);
    if (subscriptions) {
      subscriptions.forEach((subscription) => subscription.remove());
      this.listeners.delete(eventType);
    }
  }

  /**
   * Remove all event listeners
   */
  removeAllListeners(): void {
    this.listeners.forEach((subscriptions) => {
      subscriptions.forEach((subscription) => subscription.remove());
    });
    this.listeners.clear();
  }

  /**
   * Validate MRZ date format (YYMMDD)
   */
  private isValidMRZDate(date: string): boolean {
    if (!date || !PassportReaderModule.MRZ_DATE_REGEX.test(date)) {
      return false;
    }

    const month = parseInt(date.substring(2, 4), 10);
    const day = parseInt(date.substring(4, 6), 10);

    if (month < 1 || month > 12 || day < 1 || day > 31) {
      return false;
    }

    try {
      const parsedDate = PassportReaderModule.parseMRZToDate(date);
      return (
        parsedDate.getMonth() === month - 1 && parsedDate.getDate() === day
      );
    } catch {
      return false;
    }
  }

  /**
   * Parse full date to MRZ format (YYMMDD)
   */
  static parseDateToMRZ(date: Date): string {
    const year = date.getFullYear().toString().substring(2);
    const month = (date.getMonth() + 1).toString().padStart(2, "0");
    const day = date.getDate().toString().padStart(2, "0");
    return `${year}${month}${day}`;
  }

  /**
   * Parse MRZ date to full date
   */
  static parseMRZToDate(mrzDate: string): Date {
    if (mrzDate.length !== 6) {
      throw new Error("Invalid MRZ date format");
    }

    const yearFragment = parseInt(mrzDate.substring(0, 2), 10);
    const month = parseInt(mrzDate.substring(2, 4), 10) - 1;
    const day = parseInt(mrzDate.substring(4, 6), 10);
    const fullYear = PassportReaderModule.resolveYear(yearFragment);

    const date = new Date(fullYear, month, day);

    if (
      date.getFullYear() !== fullYear ||
      date.getMonth() !== month ||
      date.getDate() !== day
    ) {
      throw new Error("Invalid MRZ date values");
    }

    return date;
  }

  private ensureAndroidSupport(): PassportReaderNativeModule {
    if (!this.isAndroid) {
      throw new Error("NFC reading is only supported on Android");
    }

    if (!this.nativeModule) {
      throw new Error(
        "PassportReader native module is unavailable. Ensure the native module is properly linked."
      );
    }

    return this.nativeModule;
  }

  private static sanitizeDocumentNumber(documentNumber: string): string {
    return documentNumber ? documentNumber.replace(/\s+/g, "").toUpperCase() : "";
  }

  private static resolveYear(yearFragment: number): number {
    // Assume years 00-30 are 2000s, 31-99 are 1900s
    return yearFragment <= 30 ? 2000 + yearFragment : 1900 + yearFragment;
  }
}

export default new PassportReaderModule();
export type { MRZData, PassportData, PassportReaderEvent };
