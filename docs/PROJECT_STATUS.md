# HMBTN ReFarmed Android — Project Status

Last updated: 2026-12-16

## Project goal
Port Harvest Moon: Back to Nature ReFarmed to a native Android APK first. Improve mobile presentation, controls, app identity, language experience, and save reliability. Defer online mass multiplayer until Android gameplay is stable. Multiplayer remains a required later milestone and must integrate with the actual game runtime, not remain a separate web demo.

## Repository
- Repository: https://github.com/nurohmanalihaikal-afk/HMBTN-ReFarmed
- Working branch: `android-port-from-main`
- Development: GitHub Codespaces through Chrome on Android
- Test device: POCO X7 Pro, Android 16
- Game data must come from the user's own copy. Never commit or publicly distribute disc images, generated copyrighted game code, data packs, or APKs containing copyrighted game data.

## Verified baseline
- Android native project and SDL2 integration exist.
- First-pass multi-touch controls exist in `runtime/platform_sdl.c`.
- Android app-private save/data path exists in `runtime/main.c`.
- Android document picker exists in `android/app/src/main/java/org/hmbtn/refarmed/HMBTNActivity.java`.
- Manifest references the custom vector icon `@drawable/ic_harvest_moon_icon`.
- A debug APK was built successfully in Codespaces; user reported approximately 74–75 MB.
- User installed and launched the APK on POCO X7 Pro. It reached gameplay and displayed an in-game birthday dialogue.
- Screenshots showed large black areas, unfinished pale rectangular-looking touch controls, and English dialogue.
- Node.js multiplayer prototype under `server/` has started on port 8080 and returned HTML to a local curl request. It is not integrated with the native game runtime and is not mass multiplayer.

## Latest code changes (not yet device-verified)
- `HMBTNActivity.java`: added Android immersive fullscreen flags to hide status/navigation bars and reapply them when the app regains focus. Kept game-data installation before `super.onCreate` so SDL's native game thread does not race the data copy.
- `android/app/build.gradle`: incremented versionCode to 2 and versionName to 0.2.0-android-experimental for the next test APK.
- `android/README.md`: corrected the earlier stale statement that no APK had been built/tested and documented current limitations.
- These changes still require a new APK build and on-device verification.

## Latest code change
- Commit `0fada6fa71f314041bc80b251e9083feb7c0fd20`: moved the landscape orientation request to after SDLActivity initialization and added immersive fullscreen/navigation-bar hiding in HMBTNActivity. This is intended to correct the portrait/letterboxed viewport observed on the POCO X7 Pro. **Not yet rebuilt or device-tested.**

## Current phase
Phase 1: Android gameplay presentation and usability.

## Priority backlog
1. Pull latest branch and build the new debug APK; install it over the prior version and verify immersive fullscreen/orientation.
2. Diagnose remaining game viewport/aspect-ratio black areas using actual device dimensions and SDL output sizes.
3. Replace/finish the virtual controller visuals and verify simultaneous multi-touch.
4. Verify the custom icon on the newly installed APK; if still generic, inspect adaptive-icon/resource configuration and launcher caching.
5. Verify Indonesian translation packaging and activation; do not assume desktop translation support automatically works on Android.
6. Test data-pack installation, save creation, app restart, and save persistence.
7. Test long sessions, pause/resume, and performance on POCO X7 Pro.
8. Only after Android gameplay is stable, resume multiplayer integration.

## Multiplayer status
Deferred, not cancelled. Keep the existing prototype and plan. Do not claim online multiplayer is implemented. Final target includes public server access, rooms, player identity, synchronized in-game movement/actions, and chat integrated with actual gameplay.

## Working rules
- Continue on `android-port-from-main`; do not recreate the repository.
- Inspect current files and Git state before edits.
- Make small, reviewable changes and build/test after each meaningful change.
- Never delete user data or commit proprietary game files.
- User works only from an Android phone: give one clear, small step at a time with exact commands and paths.
- Distinguish code written, build success, and device-tested behavior.
