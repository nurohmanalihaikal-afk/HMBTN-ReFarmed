# HMBTN ReFarmed Android — Project Status

Last updated: 2026-12-17

## Project goal
Port Harvest Moon: Back to the Nature ReFarmed project to a native Android APK first. Complete a reliable mobile game experience: correct landscape/full-screen presentation without stretching, responsive touch controls, Indonesian language support, reliable saves, app identity, and stable lifecycle/performance. Defer online mass multiplayer until Android gameplay is stable. Multiplayer remains a required later milestone and must integrate with the actual game runtime, not remain a separate web demo.

## Repository and workflow
- Repository: https://github.com/nurohmanalihaikal-afk/HMBTN-ReFarmed
- Working branch: `android-port-from-main`
- Development: GitHub Codespaces through Chrome on Android; user has an Android phone only.
- Test device: POCO X7 Pro, Android 16.
- Game data must come from the user's own copy. Never commit or publicly distribute disc images, generated copyrighted game code, data packs, or APKs containing copyrighted game data.

## Verified baseline (user device)
- Android debug APK builds successfully in GitHub Codespaces.
- APK installs and launches on the user's Android phone.
- Game reaches the title screen, character/farm setup, inventory, and normal gameplay.
- User confirms all currently displayed virtual controls work: analog movement, face buttons, shoulder buttons, Start, and Select.
- User reports the game image is now substantially more full-screen. The image must remain proportionate; never stretch the 4:3/16:9 game image to fill the phone. Any final no-black-bar mode must use a deliberate crop/viewport strategy and be checked on-device.
- Native Android SDL2 integration, immersive landscape mode, virtual multi-touch controls, app-private data/save path, and Android document picker are present.
- Indonesian fan translation support exists in the upstream build script (`build.py --lang id`), but Android packaging and actual in-game activation have not yet been verified.
- Save creation, app restart, and save persistence have not yet been verified on-device.
- Node.js multiplayer prototype under `server/` is not integrated with the native game runtime and is not mass multiplayer.

## Current phase
Phase 2: Android game-data/language packaging and save reliability.

## Priority backlog
1. Verify the Android PAK packaging pipeline and test Indonesian language build (`build.py --lang id --pak`) without committing any game-derived files.
2. Verify an in-game save is written to app-private storage, survives force-close/relaunch, and can be loaded.
3. Verify the game resumes correctly after switching apps, locking/unlocking the phone, and returning from Android background.
4. Verify audio, app icon, long-session stability, heat, and performance on the actual phone.
5. Revisit viewport edge handling only if the user still sees unwanted black areas; preserve aspect ratio and avoid distortion.
6. Once the Android build is stable, resume multiplayer integration with the actual native game runtime.

## Multiplayer status
Deferred, not cancelled. The final target includes public server access, rooms, player identity, synchronized in-game movement/actions, and chat integrated with actual gameplay. Do not claim online multiplayer is implemented.

## Working rules
- Continue on `android-port-from-main`; do not recreate the repository.
- Inspect current files and Git state before edits.
- Make small, reviewable changes and build/test after each meaningful change.
- Never delete user data or commit proprietary game files.
- User works only from an Android phone: give one clear, small step at a time with exact commands and paths.
- Distinguish code written, build success, and device-tested behavior.
