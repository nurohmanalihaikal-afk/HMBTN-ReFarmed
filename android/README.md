# Android build (experimental)

This branch contains an **experimental Android port** for HMBTN ReFarmed. It includes SDL2 native linking, a first-pass multi-touch virtual gamepad, app-private save storage, and an Android document picker for user-selected game data.

A debug APK has been built in GitHub Codespaces, installed, and launched on a POCO X7 Pro (Android 16). The user has confirmed landscape/fullscreen presentation, the virtual analog, face buttons, D-pad, L1/L2/R1/R2, Start and Select, plus working tools, shops, audio and basic NPC interactions. In-game save/load is also confirmed. Screenshots confirm Indonesian dialogue and shop/NPC scenes. This remains an experimental, **not stable** build: full progression, seasons/festivals, deeper NPC relationships, force-close/relaunch persistence, lifecycle, long-session stability and performance are not yet accepted. The latest source moves R1/R2 below the upper-right HUD, and the user has successfully rebuilt the APK; the HUD visibility and R1/R2 touch response still need device confirmation.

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

## Generate and stage the Indonesian game data

The generated C code and data pack are derived from the user's own game disc and must remain local. Place your own supported USA BIN/CUE image in the repository's `disc/` folder.

For the Indonesian Android build, run this single command from the repository root:

```sh
bash android/build-android-id.sh
```

The script performs the complete required order:
1. Runs `python3 build.py --clean --lang id --pak`, so both the recompiled game code and PAK come from the Indonesian translated image.
2. Copies `build/HarvestMoonBTN.pak` to `android/app/src/main/assets/HarvestMoonBTN.pak` and verifies the staged asset byte-for-byte.
3. Runs Gradle and checks that the debug APK was actually produced.

Do not run Gradle alone after a clean checkout and expect a playable game: Android startup requires the PAK asset. The asset is generated locally and intentionally ignored by Git.

For an English build, use `python3 build.py --clean --pak`, then copy `build/HarvestMoonBTN.pak` to `android/app/src/main/assets/HarvestMoonBTN.pak` before running Gradle.

Do not commit or upload `disc/`, `generated/`, `build/`, `dist/`, `android/app/src/main/assets/HarvestMoonBTN.pak`, or an APK containing copyrighted game data to a public repository.

## Build the Android app

The recommended Indonesian build command above also builds the APK. It requires Android SDK/NDK, JDK 17, Python 3.8+, and a `gradle` executable on PATH. There is no Gradle wrapper checked into this branch. The expected output is `android/app/build/outputs/apk/debug/app-debug.apk`.

## Known work before a stable Android release
- Install the successfully rebuilt APK; verify the R1/R2 HUD-overlap correction and touch hitboxes on the POCO X7 Pro.
- Verify the custom app icon on a freshly rebuilt and reinstalled APK. The manifest references `@drawable/ic_harvest_moon_icon`; launcher caching or adaptive-icon behavior may explain an older generic icon.
- Confirm Indonesian translation coverage across the full game. Existing screenshots prove only the displayed dialogue, NPC and shop screens, not every string or menu.
- Complete a structured solo progression test: farming, shipping/payout, day advance, calendar/seasons, festivals and NPC relationship milestones.
- Verify force-close/relaunch save recovery, background/resume, screen lock, interruptions, audio resume and long-session stability.
- Measure frame pacing, thermal behavior and performance on Android.
- The latest SHA-256 PAK installer/recovery source is included in the successfully rebuilt APK; verify startup installation/recovery behavior on the device.
- GitHub Actions runs an Android NDK compile smoke test plus Java compilation for the configured ABIs. Because CI intentionally has no user-supplied disc image or generated game code, it injects non-game link stubs; this validates native compilation/linking only and does not produce a playable APK. A real APK must be built locally after `build.py --clean --pak` using your own supported disc image, then installed and tested on a device.

## Multiplayer
The separate Node.js server under `server/` is only an early prototype. It is not connected to the native game runtime and does not yet provide integrated mass multiplayer. Multiplayer is intentionally deferred until the Android game is stable; it remains a project goal.

## Current progress
See [docs/PROJECT_STATUS.md](../docs/PROJECT_STATUS.md) for the verified project status, current phase, priorities, and working rules.
