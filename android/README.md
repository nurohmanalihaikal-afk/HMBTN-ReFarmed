# Android build (experimental)

This branch contains an **experimental Android port** for HMBTN ReFarmed. It now includes SDL2 native linking, a first-pass multi-touch virtual gamepad, app-private save storage, and a system document picker that copies user-selected game data into the app. The app has not yet been built or tested on a device, so it is not a verified playable APK.

## Requirements
- Android Studio with Android SDK Platform 35 and Android NDK (side by side).
- JDK 17.
- Python 3.8+.
- Your own supported USA Harvest Moon: Back to Nature disc image in BIN/CUE format.

## Get SDL2
From the repository root:
```sh
git submodule update --init --recursive
```
SDL2 is pinned as a submodule under `android/SDL`.

## Generate the game code
The generated C code is intentionally not committed because it is derived from the user's own game disc. Place your own BIN/CUE image in the repository's `disc/` folder, then run from the repository root:
```sh
python3 build.py --clean
```
The command must complete successfully and leave the local `generated/` directory intact. The Android NDK build compiles the runtime together with those generated sources.

## Build the Android app
Open the `android/` directory in Android Studio, allow Gradle sync, then select **Build > Build Bundle(s) / APK(s) > Build APK(s)**.

If Gradle is installed separately, the equivalent command is:
```sh
cd android
gradle assembleDebug
```
There is no Gradle wrapper checked into this branch yet. A successful build should place the APK under `app/build/outputs/apk/debug/`.

## Known blockers before this is playable
- The virtual D-pad, face buttons, Start, and Select are a first-pass SDL touch implementation; layout and multi-touch behavior still need device testing.
- The Android document picker is implemented but not device-tested. For a BIN/CUE disc, select both files in the picker in the same import. A PAK can be selected on its own.
- Save/log fallback uses SDL's app-private preference directory, but save persistence and restore need device verification.
- Vulkan, the desktop launcher, second-window co-op, and desktop-only UI are not enabled.
- This repository does not include game data. Do not commit or distribute disc images, game data packs, generated game code, or APKs containing copyrighted game data.

Treat this as work in progress, not as a release build.
