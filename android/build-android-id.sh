#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "[1/3] Build the Indonesian game code and data pack from your own supported disc..."
python3 build.py --clean --lang id --pak

PAK="build/HarvestMoonBTN.pak"
if [[ ! -s "$PAK" ]]; then
    echo "ERROR: Indonesian data pack was not created: $PAK" >&2
    exit 1
fi

echo "[2/3] Stage and verify the Indonesian data pack as an Android asset..."
ASSET="android/app/src/main/assets/HarvestMoonBTN.pak"
mkdir -p "$(dirname "$ASSET")"
cp "$PAK" "$ASSET"
if ! cmp -s "$PAK" "$ASSET"; then
    echo "ERROR: Android asset differs from the generated Indonesian data pack." >&2
    exit 1
fi

echo "[3/3] Build the Android debug APK..."
cd android
gradle --no-daemon assembleDebug
APK="app/build/outputs/apk/debug/app-debug.apk"
if [[ ! -s "$APK" ]]; then
    echo "ERROR: Gradle completed without producing the expected APK: $APK" >&2
    exit 1
fi
echo "APK ready: android/$APK"
