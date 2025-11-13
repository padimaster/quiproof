#!/bin/bash

# Migration Testing Script
# This script helps test the migrated passport reader module

set -e  # Exit on error

echo "========================================="
echo "🧪 Passport Reader Migration Testing"
echo "========================================="
echo ""

# Colors for output
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Get the directory of this script
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
cd "$SCRIPT_DIR"

echo -e "${BLUE}📍 Working directory: $SCRIPT_DIR${NC}"
echo ""

# Step 1: Verify files exist
echo -e "${YELLOW}Step 1: Verifying refactored files...${NC}"
echo ""

REQUIRED_FILES=(
  "android/app/src/main/java/com/padimaster/app/PassportReaderModuleRefactored.kt"
  "android/app/src/main/java/com/padimaster/app/PassportReaderPackage.kt"
  "android/app/src/main/java/com/padimaster/app/passport/domain/models/PassportData.kt"
  "android/app/src/main/java/com/padimaster/app/passport/domain/models/Result.kt"
  "android/app/src/main/java/com/padimaster/app/passport/core/constants/ApduConstants.kt"
  "android/app/src/main/java/com/padimaster/app/passport/features/PassportOrchestrator.kt"
)

ALL_FILES_EXIST=true

for file in "${REQUIRED_FILES[@]}"; do
  if [ -f "$file" ]; then
    echo -e "${GREEN}✓${NC} $file"
  else
    echo -e "${RED}✗${NC} $file ${RED}(MISSING)${NC}"
    ALL_FILES_EXIST=false
  fi
done

if [ "$ALL_FILES_EXIST" = false ]; then
  echo ""
  echo -e "${RED}❌ Some required files are missing!${NC}"
  exit 1
fi

echo ""
echo -e "${GREEN}✓ All required files exist!${NC}"
echo ""

# Step 2: Clean build
echo -e "${YELLOW}Step 2: Cleaning build...${NC}"
echo ""

cd android

if ./gradlew clean; then
  echo -e "${GREEN}✓ Clean successful!${NC}"
else
  echo -e "${RED}✗ Clean failed!${NC}"
  exit 1
fi

cd ..
echo ""

# Step 3: Build
echo -e "${YELLOW}Step 3: Building Android app...${NC}"
echo ""

cd android

if ./gradlew assembleDebug; then
  echo -e "${GREEN}✓ Build successful!${NC}"
else
  echo -e "${RED}✗ Build failed!${NC}"
  echo ""
  echo -e "${YELLOW}💡 Try running manually:${NC}"
  echo "   cd android && ./gradlew assembleDebug --stacktrace"
  exit 1
fi

cd ..
echo ""

# Step 4: Check if device is connected
echo -e "${YELLOW}Step 4: Checking for connected devices...${NC}"
echo ""

DEVICES=$(adb devices | grep -w "device" | wc -l)

if [ "$DEVICES" -gt 0 ]; then
  echo -e "${GREEN}✓ Found $DEVICES connected device(s)${NC}"
  adb devices
else
  echo -e "${YELLOW}⚠ No devices connected${NC}"
  echo "Connect a device or start an emulator to continue testing"
  echo ""
  echo -e "${BLUE}To continue:${NC}"
  echo "  1. Connect an Android device via USB"
  echo "  2. Or start an Android emulator"
  echo "  3. Run: npm run android (or yarn android)"
fi

echo ""

# Step 5: Summary
echo "========================================="
echo -e "${GREEN}✅ Migration Verification Complete!${NC}"
echo "========================================="
echo ""
echo -e "${BLUE}Next Steps:${NC}"
echo ""
echo "1. ${YELLOW}Run the app:${NC}"
echo "   npm run android"
echo "   # or"
echo "   yarn android"
echo ""
echo "2. ${YELLOW}Watch logs:${NC}"
echo "   adb logcat | grep 'PassportReader'"
echo ""
echo "3. ${YELLOW}Test NFC:${NC}"
echo "   - Place passport on phone"
echo "   - Check logs for 'NFC TAG DETECTED'"
echo ""
echo "4. ${YELLOW}Test full read:${NC}"
echo "   - Use correct MRZ credentials"
echo "   - Check for success message"
echo ""
echo -e "${GREEN}✓ Build successful - ready to test!${NC}"
echo ""
echo "📖 For detailed testing: See MIGRATION_COMPLETED.md"
echo ""

