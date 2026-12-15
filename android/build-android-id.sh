#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
echo "[1/3] Build game with Indonesian translation and package disc data..."
python3 build.py --clean --lang id --pak
echo "[2/3] Bundle the generated game data into the Android app..."
mkdir -p android/app/src/main/assets
cp build/HarvestMoonBTN.pak android/app/src/main/assets/HarvestMoonBTN.pak
echo "[3/3] Build the Android APK..."
cd android
gradle --no-daemon assembleDebug
echo "APK ready: android/app/build/outputs/apk/debug/app-debug.apk"
