#!/bin/bash

echo "=========================================="
echo "FULL CLEAN AND REBUILD"
echo "Critical issue: Native module methods not exposed"
echo "=========================================="

# Stop everything running
echo ""
echo "Step 1: Stopping all running processes..."
pkill -f "react-native.*start" || true
pkill -f "metro" || true
pkill -f "expo" || true
adb shell am force-stop com.padimaster.app || true
sleep 2

# Clean Metro bundler cache
echo ""
echo "Step 2: Cleaning Metro bundler cache..."
rm -rf /tmp/metro-* || true
rm -rf /tmp/haste-map-* || true
rm -rf .metro || true
npx expo start --clear || true &
METRO_PID=$!
sleep 2
kill $METRO_PID || true

# Clean Android build completely
echo ""
echo "Step 3: Cleaning Android build (this will take a moment)..."
cd android

# Remove build directories
rm -rf app/build
rm -rf build
rm -rf .gradle

# Clean with gradle
./gradlew clean
./gradlew cleanBuildCache

cd ..

# Clean node modules if needed (optional - only if really stuck)
# echo ""
# echo "Step 4: Cleaning node_modules (optional - commented out)..."
# rm -rf node_modules
# npm install

# Clear watchman
echo ""
echo "Step 4: Clearing watchman..."
watchman watch-del-all 2>/dev/null || true

# Clear React Native cache
echo ""
echo "Step 5: Clearing React Native cache..."
rm -rf $TMPDIR/react-* || true
rm -rf $TMPDIR/metro-* || true

echo ""
echo "=========================================="
echo "Clean complete! Now rebuilding..."
echo "=========================================="

# Rebuild and run
echo ""
echo "Step 6: Building and running app..."
echo "This will take 3-5 minutes..."
npx expo run:android

echo ""
echo "=========================================="
echo "Build complete!"
echo "=========================================="
echo ""
echo "CRITICAL CHECK:"
echo "In the logs, look for:"
echo "  'Available methods: [...]'"
echo ""
echo "If it shows 'Available methods: []' (empty array):"
echo "  → Module methods still not exposed"
echo "  → Try rebooting your device and running this again"
echo ""
echo "If it shows methods like 'startNFCReader', 'isNFCSupported':"
echo "  → SUCCESS! Module is working"
echo "  → Now test NFC scanning"
echo ""
echo "=========================================="

