# Quick Test Guide - "Vibration But No Data" Issue

## The Problem

✅ Phone vibrates (NFC detected by Android)  
❌ No feedback in app (events not reaching React Native)

## What I Fixed

1. **Added module availability check** - Confirms PassportReader module is loaded
2. **Enhanced event listener logging** - Each listener logs when added and when it receives events
3. **Fixed useEffect dependencies** - Prevents listeners from being recreated/cleaned up
4. **Added comprehensive console logging** - Track the entire flow from button press to event receipt

## Quick Test (5 minutes)

### 1. Rebuild

```bash
cd /Users/alexpadilla/projects/invisible/project/mobile/app
./rebuild-and-test.sh
```

### 2. Open Two Terminals

**Terminal 1:** Watch logs
```bash
adb logcat | grep -E "(MainActivity|PassportReader|ReactNativeJS)"
```

**Terminal 2:** The app should be running from step 1

### 3. Check Startup Logs

In Terminal 1, you should see:

```
ReactNativeJS: ========================================
ReactNativeJS: PassportReader Module Check:
ReactNativeJS: PassportReader: [object Object]  <-- MUST NOT BE NULL
ReactNativeJS: Available methods: [...]         <-- MUST SHOW METHODS
ReactNativeJS: ========================================
ReactNativeJS: ✓ Successfully set up 5 NFC listeners  <-- CRITICAL
```

**🚨 If PassportReader is null or no methods shown:**
- Module not loaded
- Check MainApplication.kt (already confirmed it's registered ✅)
- May need to rebuild

### 4. Tap "Start NFC Scan"

Should see:
```
ReactNativeJS: 👆 START NFC SCAN BUTTON PRESSED
ReactNativeJS: ✓ PassportReader.startNFCReader() returned successfully
ReactNativeJS: Now waiting for NFC tag detection...
```

### 5. Hold Passport (Wait for Vibration)

When vibration happens, check Terminal 1:

**You MUST see:**
```
MainActivity: handleNFCIntent CALLED
MainActivity: ✓ PassportReaderModule found, calling handleNFCTag
PassportReader: handleNFCTag CALLED!
PassportReader: ✓ Event sent successfully: onNFCDetected
ReactNativeJS: 📱 onNFCDetected event received: {...}
```

## What Each Log Means

| Log | Meaning | If Missing |
|-----|---------|-----------|
| `PassportReader: [object Object]` | Module loaded | Module not registered or build issue |
| `Available methods: [...]` | Methods accessible | @ReactMethod missing or module broken |
| `✓ Successfully set up 5 NFC listeners` | Listeners registered | Component didn't mount or error in setup |
| `handleNFCIntent CALLED` | NFC tag detected by MainActivity | Foreground dispatch not enabled |
| `handleNFCTag CALLED!` | Module received tag | Module not found in React context |
| `✓ Event sent successfully` | Event sent to RN | hasActiveCatalystInstance is false |
| `📱 onNFCDetected event received` | React Native got event | **Listener not registered or event name mismatch** |

## Most Likely Issues

### Issue 1: No MainActivity logs
**Problem:** Foreground dispatch not working  
**Test:** Put this in onResume and check if it logs:
```kotlin
Log.d("MainActivity", "onResume - NFC adapter: ${nfcAdapter?.isEnabled}")
```

### Issue 2: MainActivity logs but no PassportReader logs
**Problem:** Module not in React context  
**Check:** Do you see "Available modules:" error in MainActivity?

### Issue 3: "Event sent successfully" but no "📱 onNFCDetected"
**Problem:** Listeners not active or event name mismatch  
**Verify:**
- Did you see "✓ Successfully set up 5 NFC listeners" at startup?
- Did you see any "🧹 Cleaning up" logs? (listeners were removed)

### Issue 4: Listeners being cleaned up
**Problem:** useEffect running multiple times  
**Check:** Count how many times you see "🚀 Component mounted"  
**Expected:** Only once per app launch  
**Fixed:** Using empty dependency array `[]` in useEffect

## The Flow (What Should Happen)

```
1. App starts
   ↓
2. PassportReader module loaded ✅
   ↓
3. Component mounts ✅
   ↓
4. 5 event listeners registered ✅
   ↓
5. User taps "Start NFC Scan" ✅
   ↓
6. startNFCReader() called ✅
   ↓
7. User holds passport ✅
   ↓
8. Phone vibrates (OS detected NFC) ✅
   ↓
9. MainActivity.onNewIntent() called ✅
   ↓
10. MainActivity.handleNFCIntent() called ✅
    ↓
11. PassportReaderModule.handleNFCTag() called ✅
    ↓
12. sendEvent("onNFCDetected", ...) called ✅
    ↓
13. React Native listener receives event ✅ ← **YOU ARE STUCK HERE**
    ↓
14. addLog("✓ NFC Tag Detected!") ✅
    ↓
15. User sees feedback in UI ✅
```

## Emergency Commands

If nothing works:

```bash
# Kill everything
pkill -f metro
adb shell am force-stop com.padimaster.app

# Clean everything
cd android
./gradlew clean
rm -rf .gradle
cd ..
rm -rf /tmp/metro-*

# Rebuild
npx expo run:android

# Watch logs with timestamps
adb logcat -v time | grep -E "(MainActivity|PassportReader|ReactNativeJS)"
```

## What to Send Me

If still not working, send:

1. **Module check output:**
```
PassportReader: [object Object] or null?
Available methods: [what shows here]
```

2. **Listener setup output:**
```
✓ Successfully set up 5 NFC listeners (yes/no?)
```

3. **On vibration, do you see:**
```
handleNFCIntent CALLED (yes/no?)
handleNFCTag CALLED! (yes/no?)
Event sent successfully (yes/no?)
```

4. **Do you EVER see 📱, 🔗, 📦, ✅, or ❌ emoji in ReactNativeJS logs?** (yes/no)

This will tell me exactly where it's breaking!

## Expected Success Output

When it works, you'll see:

```
ReactNativeJS: 📱 onNFCDetected event received: {tagId: "XX XX XX", techList: [...]}
[12:34:56] ✓ NFC Tag Detected!
[12:34:56] Tag ID: XX XX XX XX
[12:34:57] ✓ Connected to NFC Chip
[12:34:57] Timeout: 10000ms
[12:34:58] ✓ Raw Data Received
[12:34:58] Status: 90 00 - ✓ SUCCESS
[12:34:58] Response: 90 00
```

And a "Success!" alert will pop up with the raw data!

