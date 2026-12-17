# HMBTN ReFarmed Android — Project Status

Last updated: 2026-12-17

## Project goal
Port Harvest Moon: Back to the Nature ReFarmed project to a native Android APK first. Improve mobile presentation, controls, app identity, language experience, and save reliability. Defer online mass multiplayer until Android gameplay is stable. Multiplayer remains a required later milestone and must integrate with the actual game runtime, not remain a separate web demo.

## Repository
- Repository: https://github.com/nurohmanalihaikal-afk/HMBTN-ReFarmed
- Working branch: `android-port-from-main`
- Development: GitHub Codespaces through Chrome on Android
- Test device: POCO X7 Pro, Android 16
- Game data must come from the user's own copy. Never commit or publicly distribute disc images, generated copyrighted game code, data packs, or APKs containing copyrighted game data.

## Verified baseline
- Android native project and SDL2 integration exist.
- User confirms virtual D-pad left, right, and up work on the current installed build.
- User confirms Start and Select work.
- User confirms the four face buttons (Triangle, Circle, Cross, Square) respond in the character-name, birthday/date-of-birth, and farm-name selection screens.
- The face-button controls have not yet been confirmed across normal gameplay and all menus.
- D-pad down and simultaneous multi-touch still need explicit testing.
- User reports the virtual-button hit areas no longer activate far outside the visible buttons after the latest adjustment.
- A debug APK was built and launched on the user's Android phone; it reached gameplay and character setup.
- Remaining visual issue: game viewport has unused black areas; needs measurement and adjustment on the actual device.
- Android app-private save/data path exists in `runtime/main.c`.
- Android document picker exists in `android/app/src/main/java/org/hmbtn/refarmed/HMBTNActivity.java`.
- Node.js multiplayer prototype under `server/` is not integrated with the native game runtime and is not mass multiplayer.

## Current phase
Phase 1: Android gameplay presentation and usability.

## Priority backlog
1. Fix game viewport sizing / black unused areas on the actual Android screen.
2. Verify D-pad down and all controls during normal gameplay; verify simultaneous multi-touch.
3. Rebuild and test the latest immersive fullscreen/orientation changes if they are not already present in the installed APK.
4. Verify Indonesian translation packaging and activation; do not assume desktop translation support automatically works on Android.
5. Test data-pack installation, save creation, app restart, and save persistence.
6. Verify app icon, audio, pause/resume, long-session stability, and performance.
7. Only after Android gameplay is stable, resume multiplayer integration.

## Multiplayer status
Deferred, not cancelled. The final target includes public server access, rooms, player identity, synchronized in-game movement/actions, and chat integrated with actual gameplay. Do not claim online multiplayer is implemented.

## Working rules
- Continue on `android-port-from-main`; do not recreate the repository.
- Inspect current files and Git state before edits.
- Make small, reviewable changes and build/test after each meaningful change.
- Never delete user data or commit proprietary game files.
- User works only from an Android phone: give one clear, small step at a time with exact commands and paths.
- Distinguish code written, build success, and device-tested behavior.
