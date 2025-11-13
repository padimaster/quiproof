# Enhanced Raw Data Display

## What Was Added

You asked to see the entire raw data (bytes) from the passport reader. I've enhanced both the backend (Kotlin) and frontend (React Native) to show detailed byte information in multiple formats.

## New Features

### 1. Hex Dump with ASCII (Like hexdump -C)

Shows data in the classic hex dump format:
```
0000  90 00 61 14 4F 12 A0 00  00 02 47 10 01  |..a.O.....G..|
0010  87 01 01 5F 2E 03 AB CD  EF 90 00        |..._.......|
```

**Format:**
- **Offset** (0000, 0010): Position in the response
- **Hex bytes** (90 00 61...): Each byte in hexadecimal
- **ASCII** (|..a.O...|): Printable characters or dots

### 2. Complete Byte Array

Access to the raw byte values as numbers:
- Hexadecimal: `90 00 61 14 4F 12...`
- Decimal: `144 0 97 20 79 18...`

### 3. Status Word Details

Detailed breakdown of SW1 and SW2:
- **SW1**: `0x90` (144) - Status byte 1
- **SW2**: `0x00` (0) - Status byte 2

### 4. Enhanced Logging

All data is logged to both:
- Android logcat (for debugging)
- App console (for React Native debugging)
- App UI (for user visibility)

## UI Improvements

### Data Card Now Shows:

1. **Status Information**
   - Status word (SW1 SW2)
   - Success/error indicator (green/red)
   - Descriptive message

2. **Raw Bytes Section**
   - SW1 and SW2 in hex and decimal
   - Total byte count

3. **Hex Dump View**
   - Scrollable hex dump with offsets
   - ASCII representation
   - 16 bytes per line

4. **Raw Bytes (Hex)**
   - All bytes in hexadecimal
   - 16 bytes per line
   - Scrollable

5. **Decimal Bytes**
   - All bytes in decimal format
   - 16 bytes per line
   - Scrollable

## Code Changes

### PassportReaderModule.kt

**Added hex dump printer:**
```kotlin
private fun printHexDump(bytes: ByteArray) {
    val chunkSize = 16
    for (i in bytes.indices step chunkSize) {
        val chunk = bytes.sliceArray(i until minOf(i + chunkSize, bytes.size))
        val offset = String.format("%04X", i)
        val hex = chunk.joinToString(" ") { String.format("%02X", it) }
        val ascii = chunk.map { byte ->
            val c = byte.toInt() and 0xFF
            if (c in 32..126) c.toChar() else '.'
        }.joinToString("")
        Log.d(TAG, "$offset  $hex  |$ascii|")
    }
}
```

**Enhanced event data:**
```kotlin
sendEvent("onRawDataRead", Arguments.createMap().apply {
    putString("responseHex", responseHex)
    putString("statusWord", statusWord)
    putString("statusMessage", statusMessage)
    putInt("responseLength", response.size)
    putBoolean("success", success)
    putArray("bytes", bytesArray)          // NEW: Raw byte array
    putArray("hexDump", hexDumpLines)      // NEW: Formatted hex dump
    putInt("sw1", sw1)                     // NEW: SW1 byte
    putInt("sw2", sw2)                     // NEW: SW2 byte
})
```

### passport.tsx

**Added to NFCEvent interface:**
```typescript
interface NFCEvent {
  // ... existing fields ...
  bytes?: number[];      // NEW: Array of byte values (0-255)
  hexDump?: string[];    // NEW: Formatted hex dump lines
  sw1?: number;          // NEW: Status word byte 1
  sw2?: number;          // NEW: Status word byte 2
}
```

**Enhanced UI with multiple views:**
- Hex dump viewer with horizontal scroll
- Raw bytes in hex format (16 per line)
- Decimal bytes format (16 per line)
- SW1/SW2 details in hex and decimal

## How to Use

### Step 1: Rebuild (Already Working!)

Since your app is already working, just rebuild:
```bash
cd android
./gradlew clean
cd ..
npx expo run:android
```

### Step 2: Scan Your Passport

1. Tap "Start NFC Scan"
2. Hold your passport
3. **See detailed data!**

### Step 3: View the Data

The raw data card will now show:

**Top Section:**
- ✓ Status: 90 00 - SUCCESS
- Message: Command executed successfully
- Length: 2 bytes
- SW1: 0x90 (144)
- SW2: 0x00 (0)

**Hex Dump Section:**
```
0000  90 00  |..|
```

**Raw Bytes (Hex):**
```
90 00
```

**Decimal Bytes:**
```
144   0
```

## Example Output

### For a Simple Response (90 00)

```
Status: 90 00
Message: ✓ SUCCESS - Command executed successfully
Length: 2 bytes
SW1: 0x90 (144)
SW2: 0x00 (0)

Hex Dump:
0000  90 00  |..|

Raw Bytes (2):
90 00

Decimal Bytes:
144   0
```

### For a Larger Response (with data)

If the passport returns more data (after authentication), you'll see:

```
Status: 90 00
Message: ✓ SUCCESS
Length: 50 bytes
SW1: 0x90 (144)
SW2: 0x00 (0)

Hex Dump:
0000  61 14 4F 12 A0 00 00 02 47 10 01 87 01 01 5F 2E  |a.O.....G....._.|
0010  03 AB CD EF 90 00 ...                            |........|

Raw Bytes (50):
61 14 4F 12 A0 00 00 02 47 10 01 87 01 01 5F 2E
03 AB CD EF 90 00 ...

Decimal Bytes:
 97  20  79  18 160   0   0   2  71  16   1 135   1   1  95  46
  3 171 205 239 144   0 ...
```

## Logs You'll See

### In Android Logcat:

```
PassportReader: ========================================
PassportReader: RAW RESPONSE RECEIVED
PassportReader: ========================================
PassportReader: Response length: 2 bytes
PassportReader: Response (hex): 90 00
PassportReader: Response (raw bytes): 144, 0
PassportReader: Response (binary): 10010000 00000000
PassportReader: ----------------------------------------
PassportReader: HEX DUMP:
PassportReader: ----------------------------------------
PassportReader: 0000  90 00  |..|
PassportReader: ----------------------------------------
PassportReader: STATUS WORD ANALYSIS
PassportReader: ----------------------------------------
PassportReader: SW1: 0x90
PassportReader: SW2: 0x00
PassportReader: Status Word: 90 00
PassportReader: Status: ✓ SUCCESS - Command executed successfully
```

### In React Native Console:

```
📦 onRawDataRead event received: {
  responseHex: "90 00",
  statusWord: "90 00",
  statusMessage: "✓ SUCCESS - Command executed successfully",
  responseLength: 2,
  success: true,
  bytes: [144, 0],
  hexDump: ["0000  90 00  |..|"],
  sw1: 144,
  sw2: 0
}
📦 Raw bytes: [144, 0]
📦 Hex dump lines: ["0000  90 00  |..|"]
```

### In App Logs:

```
[12:34:56] ✓ Raw Data Received
[12:34:56] Status: 90 00 - ✓ SUCCESS - Command executed successfully
[12:34:56] SW1: 0x90 SW2: 0x00
[12:34:56] Length: 2 bytes
[12:34:56] Bytes: 90 00
```

## Understanding the Data

### Current Response (90 00)

This is the **status word only** response, which means:
- **90 00** = "OK, command successful"
- No additional data (just the status)

This is expected for the SELECT command without authentication.

### What You'll See After Authentication

Once you implement BAC/PACE authentication in Phase 2, responses will include:
- **Data bytes** (passport information)
- **Status word** (90 00 at the end)

For example:
```
61 14 4F 12 A0 00 00 02 47 10 01 87 01 01 5F 2E 03 AB CD EF 90 00
└─────────────────────────┘                                     └──┘
        Data (20 bytes)                                    Status (2)
```

## Byte Value Meanings

### Common Status Words:

| Hex   | Decimal    | Meaning |
|-------|------------|---------|
| 90 00 | 144 0      | Success |
| 61 XX | 97 XX      | Success, XX bytes available |
| 62 XX | 98 XX      | Warning |
| 63 XX | 99 XX      | Warning |
| 6A 82 | 106 130    | File not found |
| 69 82 | 105 130    | Security status not satisfied (needs auth) |

### Hex to Decimal Conversion:

```
90 hex = (9 * 16) + 0 = 144 decimal
00 hex = (0 * 16) + 0 = 0 decimal
```

## Next Steps

Now that you can see the raw bytes:

1. **Phase 1 Complete** ✅
   - NFC detection working
   - Raw communication working
   - SELECT command succeeds (90 00)
   - All bytes visible in multiple formats

2. **Phase 2: Authentication**
   - Implement BAC (Basic Access Control)
   - Or implement PACE (if supported)
   - Use passport MRZ data for keys

3. **Phase 3: Read Data Groups**
   - Read DG1 (MRZ info)
   - Read DG2 (Face photo)
   - Read SOD (Security Object)

4. **Phase 4: Parse and Display**
   - Extract name, DOB, etc.
   - Display passport photo
   - Verify signatures

## Tips for Debugging

### To see all formats of the same data:

1. **Hex** - Best for comparing with specs: `90 00`
2. **Decimal** - Best for understanding values: `144 0`
3. **Binary** - Best for bit manipulation: `10010000 00000000`
4. **Hex Dump** - Best for large data: Shows offsets and ASCII
5. **ASCII** - Shows if data contains text: `|..|` (dots = non-printable)

### When reading responses:

- Last 2 bytes = Status word (SW1 SW2)
- Everything before = Data
- If response is just 2 bytes → Status only (like current 90 00)
- If response is longer → Data + Status

---

**Your raw data is now fully visible in the UI!** 🎉

Test it by rebuilding and scanning your passport. You'll see complete byte breakdowns in hex, decimal, and hex dump formats!

