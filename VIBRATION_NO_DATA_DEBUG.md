# Vibration but No Data - Debugging Guide

## Problem

You're experiencing:
- ✅ Phone vibrates when passport is near (good - NFC tag detected by OS)
- ❌ No feedback in the app (bad - events not reaching React Native)

This means Android is detecting the NFC tag, but the data isn't flowing through to React Native.

## What I've Added

### New Debugging Features

1. **Module availability check** - Runs when the file loads to confirm PassportReader module exists
2. **Listener setup verification** - Logs each listener as it's added
3. **Event emission tracking** - Every event type logs when received
4. **Fixed useEffect dependencies** - Prevents listeners from being cleaned up unexpectedly

## Testing Steps

### Step 1: Rebuild the App

```bash
cd /Users/alexpadilla/projects/invisible/project/mobile/app
./rebuild-and-test.sh
```

Or manually:
```bash
cd android
./gradlew clean
cd ..
npx expo run:android
```

### Step 2: Open LogCat

In a new terminal:
```bash
adb logcat -c  # Clear logs
adb logcat | grep -E "(MainActivity|PassportReader|ReactNativeJS)"
```

### Step 3: Watch for Initial Setup Logs

When the app starts, you should see:

```
ReactNativeJS: ========================================
ReactNativeJS: PassportReader Module Check:
ReactNativeJS: PassportReader: [object Object]
ReactNativeJS: Is null? false
ReactNativeJS: Is undefined? false
ReactNativeJS: Available methods: [Array of methods]
ReactNativeJS: ========================================
ReactNativeJS: ========================================
ReactNativeJS: 🚀 Component mounted / useEffect triggered
ReactNativeJS: ========================================
ReactNativeJS: ========================================
ReactNativeJS: Setting up NFC listeners...
ReactNativeJS: PassportReader module available? true
ReactNativeJS: ========================================
ReactNativeJS: NativeEventEmitter created: [object]
ReactNativeJS: Adding listener: onNFCDetected
ReactNativeJS: Adding listener: onNFCConnected
ReactNativeJS: Adding listener: onRawDataRead
ReactNativeJS: Adding listener: onReadComplete
ReactNativeJS: Adding listener: onError
ReactNativeJS: ✓ Successfully set up 5 NFC listeners
```

**🚨 CRITICAL CHECK #1:**
- If you don't see "Available methods" → PassportReader module is NOT loaded
- If you see "Is null? true" or "Is undefined? true" → Module registration failed

### Step 4: Tap "Start NFC Scan"

You should see:
```
ReactNativeJS: ========================================
ReactNativeJS: 👆 START NFC SCAN BUTTON PRESSED
ReactNativeJS: ========================================
ReactNativeJS: Calling PassportReader.startNFCReader()...
PassportReader: NFC Reader started successfully
ReactNativeJS: ✓ PassportReader.startNFCReader() returned successfully
ReactNativeJS: Now waiting for NFC tag detection...
ReactNativeJS: Listeners should be active and ready to receive events
```

**🚨 CRITICAL CHECK #2:**
- If you see an error here, the module method is not accessible

### Step 5: Hold Passport (Watch for Vibration)

When you get the vibration, immediately check the logs:

**Expected Flow:**

```
MainActivity: ========================================
MainActivity: handleNFCIntent CALLED
MainActivity: Action: android.nfc.action.TECH_DISCOVERED
MainActivity: ========================================
MainActivity: ✓ Valid NFC action detected
MainActivity: ✓ NFC tag extracted from intent
MainActivity: ✓ React context is available
MainActivity: ✓ PassportReaderModule found, calling handleNFCTag
PassportReader: ========================================
PassportReader: handleNFCTag CALLED!
PassportReader: ========================================
PassportReader: Sending onNFCDetected event to React Native...
PassportReader: ✓ Event sent successfully: onNFCDetected
ReactNativeJS: 📱 onNFCDetected event received: {...}
```

## Troubleshooting Based on Logs

### Scenario 1: No "PassportReader Module Check" logs
**Problem:** File not loading or console not connected  
**Solution:** 
- Make sure you're watching the right logcat output
- Try: `adb logcat -s ReactNativeJS:* MainActivity:* PassportReader:*`

### Scenario 2: "PassportReader: null" or "undefined"
**Problem:** Module not registered in MainApplication  
**Solution:** Check that PassportReaderPackage is added to MainApplication.kt

```kotlin
override fun getPackages(): List<ReactPackage> {
    return PackageList(this).packages.apply {
        add(PassportReaderPackage())  // <-- Must be here
    }
}
```

### Scenario 3: "Available methods" is empty
**Problem:** Module class has no @ReactMethod annotations  
**Solution:** Verify PassportReaderModule.kt has @ReactMethod on all methods

### Scenario 4: Listeners not being set up
**Problem:** useEffect not running or PassportReader is null  
**Solution:** Check for errors in component mount phase

### Scenario 5: No MainActivity logs when passport held
**Problem:** Foreground dispatch not working  
**Solution:** 
- Check that onResume in MainActivity enables foreground dispatch
- Make sure app is in foreground when scanning
- Try restarting the app

### Scenario 6: MainActivity logs but no "handleNFCTag CALLED"
**Problem:** Module not being found or called  
**Solution:**
- Check "PassportReaderModule not found in context" error
- If you see "Available modules:", check if PassportReader is in the list
- May need to rebuild: `cd android && ./gradlew clean && cd ..`

### Scenario 7: "Event sent successfully" but no React Native receipt
**Problem:** Event listeners not registered or using wrong event names  
**Solution:**
- Verify you saw "✓ Successfully set up 5 NFC listeners" at app start
- Check that listener names match exactly: "onNFCDetected", not "onNfcDetected"
- Make sure listeners weren't cleaned up (check for "🧹 Cleaning up" log)

### Scenario 8: Listeners cleaned up unexpectedly
**Problem:** useEffect running multiple times  
**Solution:**
- Fixed by using empty dependency array in useEffect
- Should only see one "🚀 Component mounted" log per app launch

### Scenario 9: React context is null
**Problem:** Tag detected before React Native fully initialized  
**Solution:**
- Wait a few seconds after app opens before scanning
- The listener will handle it when context is ready
- If context never becomes available, check for JavaScript errors

## Common Root Causes

### 1. Module Not Registered
**Symptoms:** PassportReader is null/undefined  
**Fix:** Add `PassportReaderPackage()` to MainApplication.kt

### 2. Wrong Event Names
**Symptoms:** "Event sent successfully" but no receipt in React Native  
**Fix:** Ensure exact match: Kotlin `sendEvent("onNFCDetected", ...)` ↔️ JS `addListener("onNFCDetected", ...)`

### 3. Listeners Cleaned Up Too Soon
**Symptoms:** Works first time, then stops  
**Fix:** Fixed by using empty deps in useEffect

### 4. React Context Timing
**Symptoms:** "React context is null"  
**Fix:** Wait for context initialization or scan after app is fully loaded

### 5. Not Calling addListener/removeListeners
**Symptoms:** Warning about listener count  
**Fix:** Already implemented in PassportReaderModule.kt

## Quick Diagnostic Checklist

Run through this checklist with your logs:

- [ ] PassportReader module is not null/undefined
- [ ] "Available methods" shows methods like startNFCReader, isNFCSupported
- [ ] "🚀 Component mounted" appears once
- [ ] "✓ Successfully set up 5 NFC listeners" appears
- [ ] No "🧹 Cleaning up" appears unexpectedly  
- [ ] Button press shows "👆 START NFC SCAN BUTTON PRESSED"
- [ ] startNFCReader() returns successfully
- [ ] Vibration happens (OS level NFC detection)
- [ ] "handleNFCIntent CALLED" appears in MainActivity
- [ ] "handleNFCTag CALLED!" appears in PassportReader
- [ ] "✓ Event sent successfully: onNFCDetected" appears
- [ ] "📱 onNFCDetected event received" appears in ReactNativeJS

**If all checkboxes are ✅:** Data is flowing correctly!  
**If any checkbox is ❌:** That's where your issue is - see troubleshooting above.

## Next Steps After Fixing

Once you see "📱 onNFCDetected event received" in the logs:

1. You should see more events: 🔗 onNFCConnected, 📦 onRawDataRead
2. Raw data should appear in the UI
3. You're ready for Phase 2: BAC/PACE authentication

## Emergency Reset

If nothing works:

```bash
# 1. Stop Metro
pkill -f metro

# 2. Clean everything
cd android
./gradlew clean
cd ..
rm -rf node_modules
rm -rf /tmp/metro-*

# 3. Reinstall and rebuild
npm install
npx expo run:android
```

## Still Having Issues?

Look for these specific patterns in your logs and send them:

1. The "PassportReader Module Check" output
2. The "Setting up NFC listeners" output  
3. Any errors or warnings
4. What happens when you hold the passport (MainActivity logs)
5. Whether you see "Event sent successfully" 
6. Whether you see any "📱" emoji logs in ReactNativeJS

This will help identify exactly where the flow is breaking!

