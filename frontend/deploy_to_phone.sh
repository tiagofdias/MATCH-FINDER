#!/bin/bash
# Exit on any error
set -e

# Resolve paths
FRONTEND_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$FRONTEND_DIR")"

echo "🧹 1. Building Web Assets..."
cd "$FRONTEND_DIR"
npm run build

echo "🔄 2. Syncing with Capacitor..."
npx cap sync

echo "🏗️ 3. Compiling Debug APK..."
export JAVA_HOME="$HOME/.bubblewrap/jdk/jdk-17.0.11+9"
export ANDROID_HOME="$HOME/.bubblewrap/android_sdk"
cd android
./gradlew clean assembleDebug

echo "📲 4. Installing APK on Connected Device..."
# Check for connected devices first
DEVICE_COUNT=$("$ANDROID_HOME/platform-tools/adb" devices | grep -v "List of devices" | grep -v "^$" | wc -l)

if [ "$DEVICE_COUNT" -eq 0 ]; then
  echo "⚠️  No devices connected. Please connect your phone first using:"
  echo "   $ANDROID_HOME/platform-tools/adb connect <IP>:<PORT>"
  exit 1
fi

# Target your phone explicitly to avoid conflicts with duplicated mDNS connections
TARGET_DEVICE="192.168.0.146:42953"
if "$ANDROID_HOME/platform-tools/adb" devices | grep -q "$TARGET_DEVICE"; then
  echo "📲 Installing APK on $TARGET_DEVICE..."
  "$ANDROID_HOME/platform-tools/adb" -s "$TARGET_DEVICE" install -r app/build/outputs/apk/debug/app-debug.apk
else
  echo "📲 Installing APK on default device..."
  "$ANDROID_HOME/platform-tools/adb" install -r app/build/outputs/apk/debug/app-debug.apk
fi
echo "✅ Done! App successfully updated on your device."
