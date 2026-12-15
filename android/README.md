# Android build (experimental)

This is the Android packaging scaffold for HMBTN ReFarmed. It is **not yet a playable APK**: the SDL2 Android frontend, Android-specific storage handling, and touch controls still need implementation and device testing.

## Requirements
- Android Studio with Android SDK Platform 35 and Android NDK (side by side).
- JDK 17.
- Python 3.8+ and the game's supported USA disc image, owned by you, in raw BIN/CUE format.

## Get SDL2
From the repository root:
```sh
git submodule update --init --recursive
```

The SDL2 source is pinned as a git submodule under `android/SDL`.

## Generate the game code
The generated C code is intentionally not committed because it is derived from the user's own game disc:
```sh
python3 build.py --clean
```
This must complete successfully before Android's native build. Keep the generated/ directory locally.

## Build the Android app
Open the `android/` directory in Android Studio, allow Gradle sync, then build the `app` debug variant. Or:
```sh
cd android
./gradlew assembleDebug
```
The APK, if the native build succeeds, is written under `app/build/outputs/apk/debug/`.

## Current limitations
- The project currently has no Android touch overlay; a physical controller or keyboard is needed for input.
- Android storage paths and import of the user's BIN/CUE or PAK are not implemented yet.
- Vulkan, the desktop launcher, second-window co-op, and desktop-specific UI are not enabled.
- This scaffold is an engineering starting point, not a claim that Android is supported. Do not distribute APKs containing game data or generated game code.
