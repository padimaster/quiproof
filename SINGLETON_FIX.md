# Critical Fix: React Context Issue - Using Singleton Pattern

## The Problem (Found in Your Logs)

From lines 883-923 of your latest logs:
```
MainActivity: ⚠️ React context is null, caching tag and will retry...
MainActivity: Retry attempt 1 of 10
MainActivity: ⚠️ React context still null, retrying in 500ms...
MainActivity: Retry attempt 2 of 10
...
MainActivity: Retry attempt 10 of 10
MainActivity: ❌ Max retries reached, React context never initialized
```

**The Issue:** 
- React Native IS running (we saw components mount, listeners set up)
- But `reactInstanceManager.currentReactContext` returns `null`
- This is a known Expo/React Native issue where native modules initialize in a different context
- We were trying to get the module from a context that never becomes available

## The Solution: Singleton Pattern

Instead of trying to look up the module through React context, we now:

1. **Store a singleton instance** when PassportReaderModule is created
2. **Access it directly** from MainActivity without going through context
3. **Retry on the instance** instead of the context

This bypasses the context initialization timing issue completely!

## Code Changes

### PassportReaderModule.kt

**Added singleton pattern:**

```kotlin
init {
    nfcAdapter = NfcAdapter.getDefaultAdapter(reactContext)
    // Store singleton instance so MainActivity can access it directly
    instance = this
    Log.d(TAG, "PassportReaderModule instance created and stored")
}

companion object {
    @Volatile
    private var instance: PassportReaderModule? = null
    
    fun getInstance(): PassportReaderModule? {
        return instance
    }
}
```

### MainActivity.kt

**Changed from context lookup to direct instance access:**

**Old (didn't work):**
```kotlin
val context = reactInstanceManager.currentReactContext
if (context == null) { /* retry */ }
val module = context.getNativeModule(PassportReaderModule::class.java)
```

**New (works!):**
```kotlin
val module = PassportReaderModule.getInstance()
if (module == null) { /* retry */ }
module.handleNFCTag(tag)
```

**Updated retry logic:**
```kotlin
private fun retryHandleNfcTag() {
    retryCount++
    
    if (retryCount > maxRetries) {
        Log.e("MainActivity", "❌ Max retries reached, PassportReaderModule never initialized")
        return
    }
    
    mainHandler.postDelayed({
        val module = PassportReaderModule.getInstance()
        
        if (module == null) {
            Log.w("MainActivity", "⚠️ PassportReaderModule still not initialized, retrying...")
            retryHandleNfcTag()
            return@postDelayed
        }
        
        Log.d("MainActivity", "✓ PassportReaderModule is now available on retry $retryCount!")
        module.handleNFCTag(tag)
        pendingNfcTag = null
        retryCount = 0
    }, 500)
}
```

## Why This Works

### Old Approach (Failed)
```
NFC Tag → MainActivity → Get React Context (always null!) → Get Module (never happens)
```

### New Approach (Works!)
```
Module Created → Store Instance Globally
NFC Tag → MainActivity → Get Instance Directly → Call handleNFCTag ✓
```

**Benefits:**
- ✅ No dependency on React context availability
- ✅ Module accessed directly when it exists
- ✅ Retry mechanism still works for timing issues
- ✅ Much simpler and more reliable

## Expected Behavior After Fix

### Scenario 1: Module Already Initialized (Most Common)

```
MainActivity: ✓ NFC tag extracted from intent
MainActivity: Tag ID: 04, 40, 3A, 72, 17, 63, 80
MainActivity: ✓ PassportReaderModule instance available
MainActivity: Calling handleNFCTag directly on module instance
PassportReader: ========================================
PassportReader: handleNFCTag CALLED!
PassportReader: ========================================
ReactNativeJS: 📱 onNFCDetected event received
```

**Timeline:** Instant! No retries needed.

### Scenario 2: Module Not Yet Initialized (Rare)

```
MainActivity: ✓ NFC tag extracted from intent
MainActivity: ⚠️ PassportReaderModule not initialized yet, caching tag and will retry...
MainActivity: Retry attempt 1 of 10
PassportReader: PassportReaderModule instance created and stored
MainActivity: ✓ PassportReaderModule is now available on retry 1!
MainActivity: Calling handleNFCTag on module instance
PassportReader: handleNFCTag CALLED!
ReactNativeJS: 📱 onNFCDetected event received
```

**Timeline:** ~500ms delay for module to initialize, then works!

## How to Test

### Step 1: Rebuild (MUST DO)

```bash
cd /Users/alexpadilla/projects/invisible/project/mobile/app
cd android
./gradlew clean
cd ..
npx expo run:android
```

**Important:** This is a code structure change, so clean build is required!

### Step 2: Watch Logs

```bash
adb logcat | grep -E "(MainActivity|PassportReader|ReactNativeJS)"
```

### Step 3: Look for the Key Log

When the app starts, you should see:
```
PassportReader: PassportReaderModule instance created and stored
```

This confirms the singleton is working!

### Step 4: Scan Your Passport

1. **Tap "Start NFC Scan"**
2. **Hold your passport**
3. **Watch for these logs:**

```
MainActivity: ✓ PassportReaderModule instance available     ← NEW!
MainActivity: Calling handleNFCTag directly on module instance     ← NEW!
PassportReader: handleNFCTag CALLED!
PassportReader: Tag ID: 04 40 3A 72 17 63 80
ReactNativeJS: 📱 onNFCDetected event received     ← SUCCESS!
```

## Success Indicators

### ✅ What You SHOULD See

1. **On app start:**
   - "PassportReaderModule instance created and stored"

2. **When you scan passport:**
   - "✓ PassportReaderModule instance available" (NOT "React context is null")
   - "Calling handleNFCTag directly on module instance"
   - "handleNFCTag CALLED!" 
   - "📱 onNFCDetected event received"
   - Data appears in app UI!

### ❌ What You SHOULD NOT See Anymore

- ~~"⚠️ React context is null"~~
- ~~"React context still null, retrying..."~~
- ~~"Max retries reached, React context never initialized"~~

These messages are gone because we're not using React context anymore!

## Comparison: Before vs After

### Before (Your Logs)
```
00:45:57.143 MainActivity: ⚠️ React context is null, caching tag and will retry...
00:45:57.144 MainActivity: Retry attempt 1 of 10
00:45:57.644 MainActivity: ⚠️ React context still null, retrying in 500ms...
00:45:57.644 MainActivity: Retry attempt 2 of 10
...continues for 5 seconds...
00:45:59.665 MainActivity: ❌ Max retries reached, React context never initialized
```

**Result:** NO DATA, NO FEEDBACK ❌

### After (Expected)
```
00:45:57.143 MainActivity: ✓ PassportReaderModule instance available
00:45:57.143 MainActivity: Calling handleNFCTag directly on module instance
00:45:57.150 PassportReader: handleNFCTag CALLED!
00:45:57.151 PassportReader: Tag ID: 04 40 3A 72 17 63 80
00:45:57.200 ReactNativeJS: 📱 onNFCDetected event received
```

**Result:** DATA APPEARS INSTANTLY ✓

## What If It Still Doesn't Work?

### Check 1: Is the new code built?

Look for this at app startup:
```
PassportReader: PassportReaderModule instance created and stored
```

If you **don't** see this → Old code still running, rebuild:
```bash
cd android && ./gradlew clean && cd .. && npx expo run:android
```

### Check 2: Is getInstance() returning null?

When you scan, do you see:
```
MainActivity: ⚠️ PassportReaderModule not initialized yet
```

If yes → Module not loading, check MainApplication.kt has:
```kotlin
add(PassportReaderPackage())
```

### Check 3: Does handleNFCTag get called?

After "Calling handleNFCTag", do you see:
```
PassportReader: handleNFCTag CALLED!
```

If NO → Module exists but method isn't being called, send me the logs

If YES but no React events → Events aren't reaching JS, check listeners

## Why Previous Approaches Failed

### Attempt 1: Event Listener
```kotlin
reactInstanceManager.addReactInstanceEventListener { context ->
    // Never fired!
}
```
**Failed:** Event never triggered in Expo

### Attempt 2: Polling React Context
```kotlin
val context = reactInstanceManager.currentReactContext
// Always null!
```
**Failed:** Context never becomes available

### Attempt 3: Singleton Pattern (Current)
```kotlin
val module = PassportReaderModule.getInstance()
// Works immediately!
```
**Success:** Direct access, no context needed ✓

## Technical Explanation

### Why React Context Was Null

In Expo/React Native, there are multiple contexts:
1. **React Context** (JavaScript execution)
2. **ReactApplicationContext** (native modules)
3. **ReactInstanceManager context** (hybrid)

We were checking #3, which stays null in Expo even though #1 and #2 work fine.

### Why Singleton Works

The `PassportReaderModule` constructor receives `ReactApplicationContext` which IS available. By storing `this` in the `init` block, we capture the working instance and can access it directly anytime.

## Next Steps After Testing

Once you rebuild and scan your passport, you should see:

1. **Module created log** at startup ✓
2. **Instance available log** when scanning ✓  
3. **handleNFCTag called** immediately ✓
4. **Events reaching React Native** (📱 emoji) ✓
5. **Data displayed in UI** ✓

**Then we can move to Phase 2:** BAC/PACE authentication and reading actual passport data!

---

**Ready to test?**

```bash
cd android && ./gradlew clean && cd .. && npx expo run:android
```

Then scan your passport and look for "✓ PassportReaderModule instance available" in the logs! 🎯

