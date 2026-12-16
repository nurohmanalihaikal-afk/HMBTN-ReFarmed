# Android build (experimental)

This branch contains an **experimental Android port** for HMBTN ReFarmed. It includes SDL2 native linking, a first-pass multi-touch virtual gamepad, app-private save storage, and an Android document picker for user-selected game data.

A debug APK has been built successfully in GitHub Codespaces and has been installed and launched on a POCO X7 Pro (Android 16). The game reached gameplay and displayed an in-game dialogue. This is an early smoke test only, **not a stable release**: the device test exposed large unused black areas, unfinished rectangular touch-control visuals, and English dialogue. Save persistence, long-session stability, and all controls still require verification.

## Requirements
- Android SDK Platform 35 and Android NDK (side by side).
- JDK 17.
- Python 3.8+.
- Your own supported USA Harvest Moon: Back to Nature disc image in BIN/CUE format.

## Get SDL2
From the repository root:
```sh
git submodule update --init --recursive
```
SDL2 is pinned as a submodule under `android/SDL`.

## Generate the game code and data pack
The generated C code and data pack are derived from the user's own game disc and must remain local. Place your own BIN/CUE image in the repository's `disc/` folder, then run from the repository root:
```sh
python3 build.py --clean --pak
```
Do not commit or upload `disc/`, `generated/`, `build/`, `dist/`, `HarvestMoonBTN.pak`, or an APK containing copyrighted game data to a public repository.

## Build the Android app
Open the `android/` directory in Android Studio, allow Gradle sync, then select **Build > Build Bundle(s) / APK(s) > Build APK(s)**.

If Gradle is installed separately:
```sh
cd android
gradle assembleDebug
```
There is no Gradle wrapper checked into this branch yet. A successful build should place the APK under `app/build/outputs/apk/debug/`.

## Known work before a stable Android release
- Diagnose and correct the black bars / viewport sizing on the actual Android device.
- Replace the first-pass plain rectangular touch visuals with a usable virtual controller and verify simultaneous multi-touch.
- Verify the custom app icon on a freshly rebuilt and reinstalled APK. The manifest references `@drawable/ic_harvest_moon_icon`; launcher caching or adaptive-icon behavior may explain an older generic icon.
- Verify Indonesian translation packaging and activation. The desktop README documents an Indonesian fan-translation path, but Android support must be verified rather than assumed.
- Verify app-private game data installation, save creation, app restart, and save persistence.
- Test long sessions, app pause/resume, and performance on Android.

## Multiplayer
The separate Node.js server under `server/` is only an early prototype. It is not connected to the native game runtime and does not yet provide integrated mass multiplayer. Multiplayer is intentionally deferred until the Android game is stable; it remains a project goal.

## Current progress
See [docs/PROJECT_STATUS.md](../docs/PROJECT_STATUS.md) for the verified project status, current phase, priorities, and working rules.
