# Migration Guide: Old PassportReaderModule → Refactored Version

## 🎯 Quick Migration (5 minutes)

### Step 1: Backup Current Code (Optional but Recommended)
```bash
# Rename old module (don't delete yet)
mv PassportReaderModule.kt PassportReaderModule.kt.old
```

### Step 2: Use Refactored Version

The refactored version is **100% API compatible** - no changes needed in React Native code!

Update your package registration if needed:

```kotlin
// In MainApplication.kt or your package registration file

// Option A: Direct replacement (recommended)
import com.padimaster.app.PassportReaderPackage

// Add to packages
packages.add(PassportReaderPackage())
```

### Step 3: Test
```bash
# Rebuild
cd android && ./gradlew clean && cd ..

# Run app
npm run android
# or
yarn android
```

That's it! Your app now uses the refactored, maintainable version.

---

## 📋 Detailed Migration Options

### Option 1: Direct Replacement (Recommended)

**Best for:** Production apps that need immediate improvement

**Steps:**
1. Ensure the refactored files are in place (see File Checklist below)
2. Update package registration (see Step 2 above)
3. Remove or rename old `PassportReaderModule.kt`
4. Test thoroughly

**Pros:**
- ✅ Immediate benefits
- ✅ Cleaner codebase
- ✅ No duplicate code

**Cons:**
- ⚠️ Requires thorough testing
- ⚠️ No rollback path (unless you keep backup)

---

### Option 2: Side-by-Side Testing

**Best for:** Large apps with extensive passport functionality

**Steps:**

1. **Keep both modules** with different names:
```kotlin
// Rename refactored module temporarily
class PassportReaderModuleV2(reactContext: ReactApplicationContext) : 
    ReactContextBaseJavaModule(reactContext) {
    override fun getName(): String = "PassportReaderV2"
    // ... rest of code
}
```

2. **Register both:**
```kotlin
packages.add(OldPassportReaderPackage())  // Old version
packages.add(PassportReaderPackageV2())   // New version
```

3. **Test both in parallel:**
```typescript
// In React Native
import { NativeModules } from 'react-native';

const OldReader = NativeModules.PassportReader;   // Old
const NewReader = NativeModules.PassportReaderV2; // New

// Test both
const resultOld = await OldReader.readFullPassport(...);
const resultNew = await NewReader.readFullPassport(...);

// Compare results
assert.deepEqual(resultOld, resultNew);
```

4. **Once confident, switch to new:**
```kotlin
// Remove old package
// packages.add(OldPassportReaderPackage());  // Remove

// Keep new (rename back to PassportReader)
packages.add(PassportReaderPackage());
```

**Pros:**
- ✅ Safe migration
- ✅ Easy rollback
- ✅ Compare behavior

**Cons:**
- ⚠️ More code temporarily
- ⚠️ Requires test code

---

### Option 3: Feature Flag

**Best for:** Apps with feature flag infrastructure

**Steps:**

1. **Add build config:**
```kotlin
// In build.gradle
android {
    buildTypes {
        debug {
            buildConfigField "boolean", "USE_NEW_PASSPORT_READER", "true"
        }
        release {
            buildConfigField "boolean", "USE_NEW_PASSPORT_READER", "false"
        }
    }
}
```

2. **Conditional package:**
```kotlin
if (BuildConfig.USE_NEW_PASSPORT_READER) {
    packages.add(PassportReaderPackage())  // New
} else {
    packages.add(OldPassportReaderPackage())  // Old
}
```

3. **Gradual rollout:**
- Enable for debug builds
- Test extensively
- Enable for beta users
- Enable for production

**Pros:**
- ✅ Safest option
- ✅ Easy rollback
- ✅ Gradual rollout

**Cons:**
- ⚠️ Requires feature flag setup
- ⚠️ Keep both versions longer

---

## 📦 File Checklist

Ensure all these files exist after refactoring:

### Domain Layer
- [ ] `passport/domain/models/PassportData.kt`
- [ ] `passport/domain/models/Result.kt`

### Core Layer
- [ ] `passport/core/constants/ApduConstants.kt`
- [ ] `passport/core/nfc/NfcConnectionManager.kt`
- [ ] `passport/core/nfc/NfcTagReader.kt`
- [ ] `passport/core/utils/ByteUtils.kt`
- [ ] `passport/core/utils/DateFormatter.kt`

### Features Layer
- [ ] `passport/features/authentication/BacAuthenticator.kt`
- [ ] `passport/features/reading/DataGroupReader.kt`
- [ ] `passport/features/reading/strategies/ReadingStrategy.kt`
- [ ] `passport/features/reading/strategies/StandardPassportStrategy.kt`
- [ ] `passport/features/reading/strategies/PlainCommandStrategy.kt`
- [ ] `passport/features/reading/strategies/SfidStrategy.kt`
- [ ] `passport/features/PassportOrchestrator.kt`

### Bridge Layer
- [ ] `passport/bridge/ReactNativeBridge.kt`

### Presentation Layer
- [ ] `PassportReaderModuleRefactored.kt`
- [ ] `PassportReaderPackage.kt`

### Documentation
- [ ] `ARCHITECTURE.md`
- [ ] `REFACTORING_SUMMARY.md`
- [ ] `MIGRATION_GUIDE.md` (this file)

---

## 🧪 Testing Checklist

### Functional Testing
- [ ] NFC detection works
- [ ] Raw data reading (Phase 1) works
- [ ] BAC authentication works
- [ ] Full passport reading (Phase 2) works
- [ ] Error handling works (try wrong credentials)
- [ ] Connection cleanup works

### Compatibility Testing
- [ ] Test with standard passport
- [ ] Test with eID card (if applicable)
- [ ] Test with different Android versions
- [ ] Test with different NFC chip types

### Performance Testing
- [ ] Reading time is similar to old version
- [ ] Memory usage is acceptable
- [ ] No memory leaks (test multiple reads)

### Error Scenarios
- [ ] Test with invalid credentials
- [ ] Test with user removing card mid-read
- [ ] Test with NFC disabled
- [ ] Test with no NFC support
- [ ] Test with airplane mode

---

## 🐛 Troubleshooting

### Issue: Module not found
**Error:** `Cannot find module PassportReader`

**Solution:**
```bash
# Clean and rebuild
cd android
./gradlew clean
cd ..
npm start -- --reset-cache
npm run android
```

### Issue: Old module still being used
**Error:** Old logging appears

**Solution:**
1. Verify package registration:
```kotlin
// Should use PassportReaderPackage, not old one
packages.add(PassportReaderPackage())
```

2. Clean build:
```bash
cd android && ./gradlew clean && cd ..
```

### Issue: Duplicate class error
**Error:** `Duplicate class PassportReaderModule`

**Solution:**
Remove or rename old `PassportReaderModule.kt` file.

### Issue: Missing dependency
**Error:** `Cannot resolve symbol 'jmrtd'`

**Solution:**
Ensure `build.gradle` has required dependencies:
```gradle
dependencies {
    implementation 'org.jmrtd:jmrtd:0.7.34'
    implementation 'net.sf.scuba:scuba-sc-android:0.0.23'
    // ... other dependencies
}
```

---

## 🔄 Rollback Plan

If issues occur, you can quickly rollback:

### Quick Rollback
```kotlin
// In package registration
packages.add(OldPassportReaderPackage())  // Switch back to old

// Or restore from backup
git checkout PassportReaderModule.kt
```

### Full Rollback
```bash
# If you kept .old file
mv PassportReaderModule.kt.old PassportReaderModule.kt

# Remove new files
rm -rf android/app/src/main/java/com/padimaster/app/passport

# Rebuild
cd android && ./gradlew clean && cd ..
npm run android
```

---

## 📊 Verification

After migration, verify everything works:

```typescript
// In React Native
import { NativeModules, NativeEventEmitter } from 'react-native';

const PassportReader = NativeModules.PassportReader;
const eventEmitter = new NativeEventEmitter(PassportReader);

// Test 1: Check module is available
console.log('Module loaded:', PassportReader !== undefined);

// Test 2: Check NFC support
const supported = await PassportReader.isNFCSupported();
console.log('NFC supported:', supported);

// Test 3: Check events
eventEmitter.addListener('onNFCDetected', (event) => {
  console.log('NFC detected:', event);
});

// Test 4: Try reading (with real passport)
try {
  const data = await PassportReader.readFullPassport(
    passportNumber,
    dateOfBirth,
    dateOfExpiry
  );
  console.log('Success:', data);
} catch (error) {
  console.log('Error:', error);
}
```

---

## 🎓 Training for Team

Share these resources with your team:

1. **ARCHITECTURE.md** - Understand the new structure
2. **REFACTORING_SUMMARY.md** - See what changed and why
3. **Inline docs** - Every class has documentation
4. **This guide** - Migration steps and troubleshooting

### Quick Training Session (30 min)
1. Show new file structure (5 min)
2. Walk through one complete flow (10 min)
3. Show how to add new feature (10 min)
4. Q&A (5 min)

---

## ✅ Success Criteria

Migration is successful when:

- [x] All functional tests pass
- [x] No performance regression
- [x] No new bugs introduced
- [x] Team understands new structure
- [x] Old code removed (or clearly marked as deprecated)

---

## 📞 Support

If you encounter issues:

1. Check this guide's Troubleshooting section
2. Review ARCHITECTURE.md for understanding
3. Check inline documentation in code
4. Review git history for examples

---

## 🎉 Post-Migration

After successful migration:

1. **Remove old code:**
```bash
rm PassportReaderModule.kt.old
```

2. **Update documentation:**
- Document new architecture in team wiki
- Update onboarding docs
- Add to code review checklist

3. **Share learnings:**
- Host knowledge sharing session
- Document lessons learned
- Update coding standards

4. **Plan next steps:**
- Add unit tests (now easy!)
- Add integration tests
- Plan new features (now easy to add!)

---

**Congratulations! You now have a maintainable, scalable passport reading solution! 🎉**

