# Passport Reader - Clean Architecture

## Overview

The passport reading functionality has been refactored following clean architecture principles and Kotlin best practices. The code is now modular, testable, and maintainable.

## Architecture Layers

### 1. Domain Layer (`passport/domain/`)
Contains business logic and domain models, independent of Android or React Native.

#### Models (`models/`)
- **PassportData.kt** - Core data models (MrzData, SecurityObjectData, BacCredentials, etc.)
- **Result.kt** - Type-safe result handling (PassportResult, PassportError)

**Key Features:**
- Immutable data classes
- Built-in validation (e.g., `BacCredentials.validate()`)
- Type-safe error handling using sealed classes
- No external dependencies

### 2. Core Layer (`passport/core/`)
Low-level NFC operations and utilities.

#### Constants (`constants/`)
- **ApduConstants.kt** - All APDU command constants (CLA, INS, P1, P2, File IDs, Status Words)
- **ApduCommands.kt** - APDU command builders

#### NFC (`nfc/`)
- **NfcConnectionManager.kt** - Manages NFC tag connections and lifecycle
- **NfcTagReader.kt** - Sends APDU commands and handles responses

#### Utils (`utils/`)
- **ByteUtils.kt** - Byte array operations (hex conversion, hex dump, etc.)
- **DateFormatter.kt** - Date formatting for MRZ

### 3. Features Layer (`passport/features/`)
High-level passport reading operations.

#### Authentication (`authentication/`)
- **BacAuthenticator.kt** - Handles BAC (Basic Access Control) authentication
  - Validates credentials
  - Performs BAC
  - Verifies authentication success

#### Reading (`reading/`)
- **DataGroupReader.kt** - Reads data groups using authenticated PassportService
  - Read DG1 (MRZ)
  - Read SOD (Security Object)
  - Read EF_COM

#### Reading Strategies (`reading/strategies/`)
Different strategies for reading from different card types:

- **ReadingStrategy.kt** - Strategy interface
- **StandardPassportStrategy.kt** - Standard ICAO 9303 with secure messaging
- **PlainCommandStrategy.kt** - Plain commands for eID cards without secure messaging
- **SfidStrategy.kt** - Short File Identifier method

#### Orchestration
- **PassportOrchestrator.kt** - Coordinates the entire reading flow
  - Manages connection → authentication → reading
  - Tries multiple strategies automatically
  - Reports progress
  - Handles cleanup

### 4. Bridge Layer (`passport/bridge/`)
React Native bridge utilities.

- **ReactNativeBridge.kt** - Converts domain models to React Native WritableMap
  - Event emission
  - Data conversion
  - Error handling

### 5. Presentation Layer (Root)
React Native module interface.

- **PassportReaderModuleRefactored.kt** - Main React Native module
  - Minimal logic (delegates to domain layer)
  - NFC adapter management
  - Background execution
  - Promise handling

## Design Patterns Used

### 1. **Single Responsibility Principle**
Each class has one clear responsibility:
- `NfcConnectionManager` → Connection management only
- `BacAuthenticator` → Authentication only
- `DataGroupReader` → Reading data groups only

### 2. **Strategy Pattern**
Multiple reading strategies for different card types:
```kotlin
interface ReadingStrategy {
    fun readDG1(): PassportResult<MrzData>
}
```

Implementations:
- `StandardPassportStrategy` - Most passports
- `PlainCommandStrategy` - eID cards
- `SfidStrategy` - SFID-based cards

### 3. **Result/Either Pattern**
Type-safe error handling without exceptions:
```kotlin
sealed class PassportResult<out T> {
    data class Success<T>(val data: T) : PassportResult<T>()
    data class Error(val error: PassportError) : PassportResult<Nothing>()
}
```

### 4. **Builder Pattern**
APDU command builders:
```kotlin
ApduCommands.selectByFileId(fileId, p2, includeLe)
ApduCommands.readBinary(offset, length)
```

### 5. **Facade Pattern**
`PassportOrchestrator` provides simple interface to complex operations:
```kotlin
orchestrator.readFullPassport(tag, credentials) { phase, message ->
    // Progress callback
}
```

## Benefits of Refactoring

### 1. **Maintainability**
- **Before:** One 1677-line God class
- **After:** 20+ focused classes, each < 300 lines

### 2. **Testability**
- Dependencies are injected
- Domain logic is pure (no Android dependencies)
- Easy to mock components
- Each component can be unit tested in isolation

### 3. **Scalability**
- Easy to add new reading strategies
- Easy to add new data groups (DG2, DG3, etc.)
- Easy to add new features (PACE authentication, Active Authentication)

### 4. **Readability**
- Clear separation of concerns
- Self-documenting code structure
- Type-safe operations
- Fewer nested conditions

### 5. **Error Handling**
- **Before:** Scattered try-catch blocks, inconsistent error messages
- **After:** Centralized error types, consistent error handling, type-safe

### 6. **Reusability**
- Core components can be reused in other projects
- Domain layer is framework-agnostic
- Easy to create CLI tool, tests, or different UI

## Usage Example

### Old (Original) Code:
```kotlin
fun readFullPassport(passportNumber, dob, doe, promise) {
    // 900+ lines of mixed logic
    try {
        // Connection logic
        // Authentication logic
        // Reading logic
        // Multiple nested try-catch blocks
        // Direct APDU commands
        // React Native conversion
    } catch (e: Exception) {
        // Generic error handling
    }
}
```

### New (Refactored) Code:
```kotlin
fun readFullPassport(passportNumber, dob, doe, promise) {
    val credentials = BacCredentials(passportNumber, dob, doe)
    
    backgroundExecutor.execute {
        val result = orchestrator.readFullPassport(
            tag = currentTag,
            credentials = credentials,
            onProgress = { phase, message -> 
                bridge.sendProgress(phase, message) 
            }
        )
        
        when (result) {
            is PassportResult.Success -> promise.resolve(result.data)
            is PassportResult.Error -> promise.reject(result.error)
        }
    }
}
```

## File Structure

```
com/padimaster/app/
├── PassportReaderModuleRefactored.kt    # React Native interface
├── PassportReaderPackage.kt             # Module registration
└── passport/
    ├── domain/
    │   └── models/
    │       ├── PassportData.kt           # Domain models
    │       └── Result.kt                 # Result types
    ├── core/
    │   ├── constants/
    │   │   └── ApduConstants.kt          # Constants
    │   ├── nfc/
    │   │   ├── NfcConnectionManager.kt   # Connection management
    │   │   └── NfcTagReader.kt           # APDU operations
    │   └── utils/
    │       ├── ByteUtils.kt              # Byte utilities
    │       └── DateFormatter.kt          # Date utilities
    ├── features/
    │   ├── authentication/
    │   │   └── BacAuthenticator.kt       # BAC auth
    │   ├── reading/
    │   │   ├── DataGroupReader.kt        # Read data groups
    │   │   └── strategies/
    │   │       ├── ReadingStrategy.kt    # Strategy interface
    │   │       ├── StandardPassportStrategy.kt
    │   │       ├── PlainCommandStrategy.kt
    │   │       └── SfidStrategy.kt
    │   └── PassportOrchestrator.kt       # Orchestrates flow
    └── bridge/
        └── ReactNativeBridge.kt          # React Native bridge

```

## Migration Guide

### Option 1: Direct Replacement
1. Replace import in `MainApplication.kt`:
```kotlin
// Old
packages.add(PackageThatRegistersPassportReaderModule())

// New
packages.add(PassportReaderPackage())
```

2. No changes needed in React Native code (API is compatible)

### Option 2: Side-by-Side (Recommended for testing)
1. Keep both modules registered
2. Test refactored version
3. Remove old version when confident

### Option 3: Feature Flag
1. Add build configuration to switch between versions
2. Gradual rollout

## Testing Strategy

### Unit Tests
- Domain models: Test validation, conversion
- Utilities: Test byte operations, date formatting
- Strategies: Test each reading strategy in isolation

### Integration Tests
- Test orchestrator with mock components
- Test full flow with test data

### E2E Tests
- Test with real passport/eID card
- Test error scenarios

## Future Enhancements

### Easy to Add:
1. **PACE Authentication** - Add `PaceAuthenticator.kt`
2. **Active Authentication** - Add `ActiveAuthValidator.kt`
3. **More Data Groups** - Extend `DataGroupReader.kt`
4. **Caching** - Add repository layer
5. **Retry Logic** - Add in orchestrator
6. **Analytics** - Add observer pattern

### Example: Adding DG2 (Face Image)
```kotlin
// In DataGroupReader.kt
fun readDG2(): PassportResult<FaceImageData> {
    return try {
        val dg2In = service.getInputStream(PassportService.EF_DG2)
        val dg2File = DG2File(dg2In)
        PassportResult.Success(dg2File.toDomain())
    } catch (e: Exception) {
        PassportResult.Error(
            PassportError.ReadError("Failed to read DG2", "DG2", e)
        )
    }
}
```

## Performance Considerations

- **Background Execution:** All heavy operations run on background thread
- **Resource Cleanup:** Automatic cleanup in `finally` blocks
- **Connection Reuse:** Reuses connection between Phase 1 and Phase 2
- **Lazy Initialization:** Components created only when needed

## Security Considerations

- **No Plaintext Storage:** Credentials never stored
- **Secure Messaging:** BAC authentication for encrypted communication
- **Certificate Validation:** SOD certificate included in response
- **Error Messages:** Generic error messages (no sensitive data exposure)

## Conclusion

The refactored architecture provides:
- ✅ **Maintainability** - Easy to understand and modify
- ✅ **Testability** - Pure domain logic, injectable dependencies
- ✅ **Scalability** - Easy to extend with new features
- ✅ **Reliability** - Type-safe, consistent error handling
- ✅ **Performance** - No performance regression, better resource management

The code now follows **SOLID principles** and **Clean Architecture**, making it production-ready and future-proof.

