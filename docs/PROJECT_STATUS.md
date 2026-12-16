# HMBTN ReFarmed Android — Project Status

Last updated: 2026-12-16

## Project goal
Port the existing Harvest Moon: Back to Nature ReFarmed project to a native Android APK first. Improve mobile presentation, controls, app identity, language experience, and save reliability. Defer online mass multiplayer until the Android game is stable. Multiplayer remains a required later milestone and must ultimately integrate with the actual game runtime, not remain a separate web demo.

## Repository
- Repository: https://github.com/nurohmanalihaikal-afk/HMBTN-ReFarmed
- Working branch: `android-port-from-main`
- Development environment: GitHub Codespaces accessed from Android Chrome
- User device: POCO X7 Pro, Android 16
- Game data: user-owned copy only; never commit disc images, generated copyrighted game code, data packs, or APKs containing copyrighted game data.

## Verified work completed
- Android native project and SDL2 integration are present.
- First-pass multi-touch virtual controls are present in `runtime/platform_sdl.c`.
- Android app-private save/data path is implemented in `runtime/main.c`.
- Android document picker activity is present in `android/app/src/main/java/org/hmbtn/refarmed/HMBTNActivity.java`.
- Custom vector app icon resource exists at `android/app/src/main/res/drawable/ic_harvest_moon_icon.xml`; the manifest references it. If the installed app still shows the generic Android icon, verify the latest APK was rebuilt and reinstalled, and inspect launcher/adaptive icon behavior before changing resources.
- A debug APK was successfully built in Codespaces; user reported a roughly 74–75 MB APK.
- User installed and launched the APK on POCO X7 Pro. The game reached gameplay and an in-game birthday dialogue.
- Device screenshots show large unused black areas, touch controls rendered as plain pale rectangles, and English dialogue. These are known UX issues requiring investigation.
- A Node.js multiplayer prototype exists under `server/`. It previously started on port 8080 and returned the prototype HTML to a local curl request. It is not integrated into the native game runtime and is not mass multiplayer yet.

## Current phase
Phase 1: Android gameplay presentation and usability.

## Priority backlog
1. Reproduce and diagnose the black bars / viewport sizing on the actual Android device. Inspect SDL window dimensions, renderer output dimensions, aspect-ratio/scaling code, Android fullscreen/immersive behavior, and touch overlay coordinates before editing.
2. Replace the first-pass plain rectangular touch visuals with a usable, clearly labelled virtual controller; preserve simultaneous multi-touch input.
3. Verify app icon on a freshly rebuilt and reinstalled APK. The manifest currently points to the custom vector drawable; check whether adaptive icon resources or launcher caching explain the generic icon.
4. Investigate Indonesian language support. The repository README documents an Indonesian fan translation path in the desktop project, but do not assume the Android build currently packages or activates it. Verify the build pipeline and language assets first.
5. Test app-private game data installation, save creation, app restart, and save persistence.
6. Produce and install a new debug APK, then test each fix on the POCO X7 Pro.
7. Only after Android gameplay is stable, resume multiplayer integration work.

## Multiplayer status
Deferred, not cancelled. Keep the existing prototype and documentation. Do not claim online multiplayer is implemented. The eventual goal is a public server, rooms, player identity, synchronized in-game movement/actions, and chat integrated with the actual game.

## Working rules
- Continue from this branch; do not recreate the repository.
- Inspect current files and Git state before edits.
- Make small, reviewable changes and build/test after each meaningful change.
- Never delete user data or commit proprietary game files.
- User works only from an Android phone. Give one clear, small step at a time, with exact terminal commands and paths when needed.
- Record verified results separately from assumptions.
