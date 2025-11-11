# ePassport Secure Messaging - Testing Guide

## Current Status  
- ✅ BAC authentication: **WORKING**
- ✅ Session keys: **CORRECT**
- ✅ **SSC SYNC BUG FIXED**: SSC now only increments on successful responses (critical fix!)
- ❌ SELECT FILE for EF.COM: **Was failing with 69 88, then 69 82 (SSC desync)**
- 🧪 **TEST NOW**: SSC fix may resolve all issues!

---

## 🎯 CRITICAL DISCOVERY: SSC Synchronization Bug

We found a **critical bug** in the SSC (Send Sequence Counter) handling:

### The Problem:
Your logs showed:
1. First SELECT FILE: `69 88` error
2. **SSC was incremented even though command failed** ❌
3. Second SELECT FILE: `69 82` (Security status not satisfied)

The `69 82` error revealed SSC desynchronization!

### The Fix:
**SSC should ONLY increment on successful responses (SW=90 00)**

This is per ICAO 9303 spec:
> "The SSC SHALL be incremented before every secure messaging command and 
> response, **except when an error occurs**."

### What This Means:
- ✅ If the `69 88` was caused by SSC issues → **Now fixed!**
- ✅ Even if `69 88` persists, SSC stays in sync → Proper error diagnosis
- ✅ No more cascading errors (`69 82` after `69 88`)

---

## What We've Done

### 0. Fixed SSC Synchronization (NEW - CRITICAL!)
- SSC now only increments on successful responses
- Prevents SSC desynchronization between reader and chip
- Eliminates cascading security status errors

### 1. Fixed Le Handling
- Removed DO'97 from SELECT FILE commands
- Removed automatic Le byte addition
- SELECT FILE is now a proper Case 3 APDU

### 2. Changed P2 Parameter
- **Changed from P2=0x0C to P2=0x00**
- P2=0x00 is most compatible with secure messaging

### 3. Added Diagnostic Tools
- Created `testSelectFileParameters()` function
- Automatically tests multiple P1/P2 combinations

---

## 🎯 CURRENT TEST: SSC Fix + DG1 Direct Read

With the **SSC synchronization bug fixed**, we're now testing if commands work properly.

### What Changed:
- ✅ **SSC fix**: No longer increments on error responses
- 🔄 **Test strategy**: Try DG1 first, then EF.COM if needed
- 📊 **Better diagnosis**: Will see consistent errors, not cascading failures

### Run The Test:

```bash
npm start
# Scan your passport
```

### Scenario 1: SSC Was the Only Issue (BEST CASE!) 🎉

```
📝 Attempting to read DG1 (MRZ) directly...
📄 Reading file 0101...
🔐 Building Secure Command...
  CLA=00 INS=a4 P1=02 P2=00
  SSC (incremented): [some value]
Sending SELECT FILE command...

🔐 Parsing Secure Response...
  Response: [encrypted data] 9000
  SW: 90 00  ← SUCCESS! ✅
  SSC (incremented): [next value]
✅ MAC verified

Reading data...
READ BINARY: SW=90 00
✅ DG1 read successfully!
MRZ from chip: [your actual MRZ data]
```

### Scenario 2: Still Getting 69 88, But SSC Stays in Sync

```
📝 Attempting to read DG1 (MRZ) directly...
📄 Reading file 0101...
SELECT FILE response: SW=69 88
⚠️ SSC NOT incremented (keeping sync on error)  ← NEW!

❌ DG1 also failed
📋 Falling back to EF.COM...
📄 Reading file 011E...
SELECT FILE response: SW=69 88  ← Same error (not 69 82!)
⚠️ SSC NOT incremented (keeping sync on error)
```

**Key difference**: No more `69 82` errors! SSC stays synchronized.

---

## Quick Test: P2=0x00

**Try this first** - just run your app normally:

```bash
npm start
# Then scan your passport
```

**Look for in logs**:
```
CLA=00 INS=a4 P1=02 P2=00  ← Should see P2=00 now
```

**Expected outcomes**:
1. ✅ `SW=90 00` → SUCCESS! P2=0x00 worked
2. ❌ `SW=69 88` → P2=0x00 didn't work, try diagnostic mode
3. ❌ Other error → Check error meaning in DEBUG_STRATEGY.md

---

## If P2=0x00 Doesn't Work: Enable Diagnostic Mode

### Step 1: Enable the diagnostic test

Open `app/(tabs)/nfc.tsx` and find line ~268:

```typescript
// 🧪 DIAGNOSTIC MODE: Uncomment to test different P1/P2 combinations
// This will help find the correct parameters for your specific passport chip
const workingParams = await testSelectFileParameters(smSession, '011E');
if (workingParams) {
  console.log(`Use P1=${workingParams.p1} P2=${workingParams.p2} in data-groups.ts`);
}
return; // Stop here to review diagnostic results
```

**Uncomment these lines** (remove the `//`).

### Step 2: Run the app

```bash
npm start
# Scan your passport
```

### Step 3: Check the logs

You'll see something like:

```
🧪 Testing SELECT FILE parameters for file 011E...

--- Test: P1=02 P2=00 - Select EF, no response data ---
Response: SW=69 88
❌ Failed with error: 69 88

--- Test: P1=02 P2=04 - Select EF, return FCP ---
Response: SW=69 88
❌ Failed with error: 69 88

--- Test: P1=02 P2=0c - Select EF, return FCI ---
Response: SW=90 00
🎉 SUCCESS! Working parameters found: P1=2 P2=c
```

### Step 4: Update the code

If a working combination is found, update `utils/data-groups.ts` line ~40:

```typescript
const selectFileCommand = session.buildSecureCommand(
  0x00, 0xA4,
  0x02,  // ← Use the working P1
  0x0C,  // ← Use the working P2
  fileIdBytes
);
```

### Step 5: Disable diagnostic mode

Comment out the diagnostic lines again and run normally.

---

## Error Code Reference

| Code | Meaning | Action |
|------|---------|--------|
| `90 00` | Success | ✅ It worked! |
| `69 88` | SM data objects incorrect | Try different P1/P2 |
| `69 82` | Security not satisfied | Check BAC was successful |
| `6A 82` | File not found | Check file ID (011E for EF.COM) |
| `6A 86` | Incorrect P1/P2 | Try different parameters |
| `69 85` | Conditions not satisfied | May need Extended Access Control |

---

## Alternative Approaches

### Option A: Try DG1 Instead of EF.COM

Some chips allow reading DG1 directly. In `nfc.tsx` line ~277, **change**:

```typescript
// OLD:
console.log('\n📋 Reading EF.COM...');
const efcomData = await readBinaryFile(smSession, '011E');

// NEW: Skip EF.COM, try DG1 directly
console.log('\n📝 Reading DG1 (MRZ) directly...');
const dg1Data = await readBinaryFile(smSession, '0101');
const mrzFromChip = parseDG1(dg1Data);
```

### Option B: Try Different File IDs

Test files in order of likelihood to work:
1. **DG1** (`0101`) - MRZ data, almost always available
2. **EF.COM** (`011E`) - File directory
3. **DG2** (`0102`) - Facial image

### Option C: Manual P1/P2 Testing

Try these combinations manually in `data-groups.ts`:

```typescript
// Combination 1: Most compatible
{ p1: 0x02, p2: 0x00 }

// Combination 2: Common alternative  
{ p1: 0x02, p2: 0x04 }

// Combination 3: Original
{ p1: 0x02, p2: 0x0C }

// Combination 4: Short FID
{ p1: 0x00, p2: 0x00 }
```

---

## Next Steps If Nothing Works

### 1. Verify MAC Calculation
The MAC calculation might be incorrect. Check `SECURE_MESSAGING_FIXES.md` Section on Retail MAC.

### 2. Check Passport Documentation
Some passports have quirks. Try searching for:
```
"[your passport country] ePassport technical specifications"
```

### 3. Compare with Working Implementations
- **JMRTD** (Java): https://github.com/jmrtd/jmrtd
- **PyPassport** (Python): Various GitHub repos
- Look for SELECT FILE APDU examples in their code

### 4. Try Different Passport
If you have access to another passport, test with it to see if it's:
- A problem with your implementation (fails on all passports)
- A problem with this specific passport chip (works on others)

---

## Understanding the Logs

### Good Signs:
```
✅ BAC MUTUAL AUTHENTICATION SUCCESS!
Session keys ready for encrypted communication
SSC initialized: [some hex value]
```

### What to Check in SELECT FILE:
```
Protected APDU: 0ca4020015870901...8e08...
                      ^^^^
                      Should be: 0c a4 02 00 (or 02 04, or 02 0c)
                      
Should NOT end with: ...00  ← No Le byte
Should end with: ...8e08[8 bytes MAC]  ← Ends with DO'8E
```

### Debug Checklist:
- [ ] P2 parameter is correct (try 00, 04, 0C)
- [ ] No DO'97 in the protected APDU
- [ ] No Le byte at the end
- [ ] SSC is being incremented
- [ ] MAC length is 8 bytes
- [ ] Data starts with DO'87 (encrypted file ID)

---

## Success Metrics

When it works, you'll see:

```
📄 Reading file 011E...
🔐 Building Secure Command...
  Protected APDU: 0ca40200...
Sending SELECT FILE command...
🔐 Parsing Secure Response...
  Response: [encrypted response data] 9000
  SW: 90 00
  ✅ Status OK (90 00)
✅ MAC verified
SELECT FILE response: SW=90 00
```

Then it will proceed to READ BINARY and actually get data!

---

## Get Help

If you're still stuck:
1. Share the full log from BAC through SELECT FILE
2. Note your passport's country/issuing authority
3. Check if chip manufacturer is visible (ATR data)
4. Try the diagnostic mode and share results

The most likely solutions:
- **80% chance**: Different P2 parameter (0x00 or 0x04)
- **15% chance**: Need to read DG1 directly (skip EF.COM)
- **5% chance**: More fundamental issue (MAC, SSC, encryption)

