#!/bin/bash

# NFC Passport Reader - Rebuild and Test Script

echo "=========================================="
echo "Rebuilding Android App for NFC Testing"
echo "=========================================="

# Clean Android build
echo ""
echo "Step 1: Cleaning Android build..."
cd android
./gradlew clean
cd ..

# Kill any running Metro bundler
echo ""
echo "Step 2: Stopping Metro bundler..."
pkill -f "react-native.*start" || true
pkill -f "metro" || true

# Clear React Native cache
echo ""
echo "Step 3: Clearing Metro cache..."
rm -rf /tmp/metro-* || true
rm -rf /tmp/haste-map-* || true

# Rebuild and run
echo ""
echo "Step 4: Building and running app..."
echo "This will take a few minutes..."
npx expo run:android

echo ""
echo "=========================================="
echo "Build complete!"
echo "=========================================="
echo ""
echo "Next steps:"
echo "1. In a new terminal, run: adb logcat | grep -E '(MainActivity|PassportReader|ReactNativeJS)'"
echo "2. Open the app and tap 'Start NFC Scan'"
echo "3. Hold your passport against the back of your phone"
echo "4. Watch the logs to see the full flow"
echo ""
echo "See DEBUG_NFC.md for detailed debugging guide"
echo "=========================================="

