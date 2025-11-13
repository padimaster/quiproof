# NFC Passport Reader - Debugging Guide

## What's Been Added

I've added comprehensive logging throughout the NFC reading flow to help you identify exactly where the issue is.

## How to Debug

### Step 1: Build and Run
```bash
cd android
./gradlew clean
cd ..
npx expo run:android
```

### Step 2: Monitor Logs
Open Android Studio Logcat or run:
```bash
adb logcat | grep -E "(MainActivity|PassportReader|ReactNativeJS)"
```

### Step 3: Trigger NFC Scan
1. Open the app
2. Tap "Start NFC Scan"
3. Hold your passport against the back of your phone
4. Watch the logs

## What to Look For

### Phase 1: App Initialization
You should see:
```
Setting up NFC listeners...
✓ Set up 5 NFC listeners
NFC Supported: true
NFC Enabled: true
```

### Phase 2: User Starts Scan
When you tap "Start NFC Scan", you should see:
```
Starting NFC Reader...
✓ NFC Reader started
```

### Phase 3: NFC Tag Detection (MainActivity)
When you hold the passport, you should see:
```
MainActivity: ========================================
MainActivity: handleNFCIntent CALLED
MainActivity: Action: android.nfc.action.TECH_DISCOVERED
MainActivity: ========================================
MainActivity: ✓ Valid NFC action detected
MainActivity: ✓ NFC tag extracted from intent
MainActivity: Tag ID: XX XX XX XX...
MainActivity: Tag technologies: ...IsoDep...
MainActivity: ✓ React context is available
MainActivity: ✓ PassportReaderModule found, calling handleNFCTag
```

### Phase 4: PassportReaderModule.handleNFCTag
```
PassportReader: ========================================
PassportReader: handleNFCTag CALLED!
PassportReader: ========================================
PassportReader: Tag ID: XX XX XX XX
PassportReader: Tech List:
PassportReader:   - android.nfc.tech.IsoDep
PassportReader: Sending onNFCDetected event to React Native...
PassportReader: ✓ Event sent successfully: onNFCDetected
PassportReader: ✓ Tag is ISO-DEP compatible
PassportReader: Starting background thread to read raw data...
```

### Phase 5: React Native Receives Event
```
ReactNativeJS: 📱 onNFCDetected event received: {tagId: "...", techList: [...]}
```

### Phase 6: Raw Data Reading
```
PassportReader: ========================================
PassportReader: readRawNFCData CALLED!
PassportReader: ========================================
PassportReader: CONNECTING TO NFC CHIP...
PassportReader: ✓ Connected to NFC chip
PassportReader: Chip Information:
PassportReader:   - Timeout: 10000ms
PassportReader:   - Max Transceive Length: XXXX bytes
PassportReader: Sending onNFCConnected event to React Native...
PassportReader: ✓ Event sent successfully: onNFCConnected
```

### Phase 7: React Native Receives Connection
```
ReactNativeJS: 🔗 onNFCConnected event received: {timeout: 10000, ...}
```

### Phase 8: SELECT Command and Response
```
PassportReader: SENDING SELECT COMMAND...
PassportReader: Command (hex): 00 A4 04 0C 07 A0 00 00 02 47 10 01
PassportReader: Sending command to chip...
PassportReader: ✓ Received response from chip!
PassportReader: ========================================
PassportReader: RAW RESPONSE RECEIVED
PassportReader: ========================================
PassportReader: Response length: X bytes
PassportReader: Response (hex): XX XX XX XX...
PassportReader: Response (raw bytes): XXX, XXX, XXX...
PassportReader: STATUS WORD ANALYSIS
PassportReader: Status Word: 90 00
PassportReader: Status: ✓ SUCCESS - Command executed successfully
```

### Phase 9: React Native Receives Raw Data
```
ReactNativeJS: 📦 onRawDataRead event received: {responseHex: "...", statusWord: "90 00", ...}
```

### Phase 10: Complete
```
PassportReader: PHASE 1 COMPLETE
PassportReader: ✓ Successfully read raw data from passport chip
ReactNativeJS: ✅ onReadComplete event received: {phase: "1", ...}
```

## Common Issues and Solutions

### Issue 1: No logs from MainActivity
**Symptom:** No "handleNFCIntent CALLED" log appears
**Solution:** 
- Check that NFC is enabled on your device
- Make sure foreground dispatch is working
- Try restarting the app

### Issue 2: "React context is null"
**Symptom:** "⚠️ React context is null, waiting for context initialization..."
**Solution:** 
- Wait a moment after the app starts before scanning
- The listener will handle it when context is ready

### Issue 3: "PassportReaderModule not found"
**Symptom:** "❌ PassportReaderModule not found in context"
**Solution:**
- Clean and rebuild: `cd android && ./gradlew clean && cd ..`
- Make sure PassportReaderPackage is registered in MainApplication

### Issue 4: Events not reaching React Native
**Symptom:** Logs show "Event sent successfully" but no console.log in React Native
**Solution:**
- Check that listeners are set up before scanning starts
- Look for "Setting up NFC listeners..." log
- Make sure hasActiveCatalystInstance is true

### Issue 5: Connection fails
**Symptom:** Error in readRawNFCData
**Solution:**
- Make sure passport is held steady
- Try increasing timeout (already set to 10 seconds)
- Some passports require multiple attempts

### Issue 6: Status Word is not "90 00"
**Symptom:** Response received but status indicates error
**Solution:**
- Check the status code in logs
- Most common: 6A 82 = File not found (normal if passport needs authentication)
- This is expected for Phase 1 - authentication will come in Phase 2

## What Should Happen (Summary)

For a successful Phase 1 raw data read, you should see:

1. ✅ App starts and sets up listeners
2. ✅ User taps "Start NFC Scan"
3. ✅ User holds passport against phone
4. ✅ MainActivity detects NFC tag
5. ✅ handleNFCTag is called
6. ✅ Event "onNFCDetected" reaches React Native
7. ✅ IsoDep connection established
8. ✅ Event "onNFCConnected" reaches React Native
9. ✅ SELECT command sent
10. ✅ Response received (with status word)
11. ✅ Event "onRawDataRead" reaches React Native
12. ✅ Raw data displayed in UI

If any step doesn't happen, the logs will tell you exactly where it stopped!

