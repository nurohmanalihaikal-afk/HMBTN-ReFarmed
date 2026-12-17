# HMBTN ReFarmed Android — Locked Project Status

Last updated: 2026-12-17

## Final product vision — unchanged
Android-first Harvest Moon BTN ReFarmed that eventually becomes an MMO-scale shared world for hundreds and ultimately thousands of concurrent real players. Players gather in a lively shared Mineral Town, meet and interact, chat and attend events. Each player owns a persistent private farm; visits require permission. The world has a shared global calendar/time and hybrid NPC + real-player population.

## Critical work-order correction — OFFLINE FIRST
**The user explicitly wants to finish and enjoy the game alone first, before turning on or integrating online multiplayer into normal gameplay. Do not start Android WebSocket integration, account systems, public server deployment, online town, or MMO scaling until the offline single-player phase is complete and accepted by the user.**

The MMO goal is not cancelled or reduced. It is deliberately deferred to Phase 2. Preserve all MMO requirements in `docs/ONLINE_MASS_MULTIPLAYER_PLAN.md`.

## Phase 1 — offline single-player completion (ACTIVE)
Goal: user can install the Android APK, play the complete supported Harvest Moon BTN single-player experience comfortably without needing internet, and trust that progress is saved.

Required work, in order:
1. Preserve the verified Android foundation: landscape-first fullscreen with correct aspect ratio (no stretching), virtual analog and all PS controls, touch/menu navigation, app-private game-data storage.
2. Verify Indonesian game build end-to-end. The source build supports `build.py --lang id --pak`; verify the resulting Android build actually loads Indonesian dialogue/menus. Never claim translated until tested in game.
3. Verify normal in-game memory-card save/load and persistence across app force-close/relaunch. Confirm save files are written to app-private storage and survive APK updates that do not uninstall/clear app data.
4. Audit and test game lifecycle: background/resume, screen lock/unlock, incoming interruption, audio pause/resume, orientation lock, and no save corruption.
5. Test core solo gameplay loop: new game, character name/birthday/favorite, farm name, first day, movement, tools, inventory, shipping, sleep/day advance, seasons/calendar, events and festivals. Record bugs and fix only verified defects.
6. Test menus and touch usability on the actual phone: taps, drag/hold, inventory/item selection, dialogue, shop/menu navigation, and simultaneous virtual controls. Do not invent unsupported touchscreen drag-and-drop mechanics; first verify what the original game supports.
7. Check audio, rendering quality/performance, frame pacing, thermal behavior, long play sessions, crash/relaunch recovery.
8. Only after these checks, create a stable offline APK milestone and obtain the user's explicit acceptance that solo play is ready.

## Phase 2 — online MMO (DEFERRED until Phase 1 accepted)
- Shared global world and calendar.
- Busy shared Mineral Town: town square/town hall, restaurant, clinic, library, neighbors, blacksmith, beach and festival spaces.
- Real-player presence, movement, proximity visibility, chat, interactions, shared activities and festivals.
- Independent persistent private farms, permission-based visits and co-op farm activities.
- Authentication, player profiles, server-authoritative game state, durable persistence, moderation and abuse controls.
- Horizontal scaling through zones/shards/instances and interest management; load test progressively to hundreds and then thousands concurrent.
- Android game integration via a secure WebSocket bridge and native event queue.
- Do not claim MMO scale until measured load tests prove it.

## Verified Android baseline
- APK has been built, installed and launched on user's POCO X7 Pro (Android 16).
- Game reaches title, setup, inventory and gameplay.
- User confirmed analog, face buttons, D-pad, L1/L2/R1/R2, Start and Select work.
- User confirmed fullscreen presentation improved substantially; preserve aspect ratio and do not stretch the game image.
- Android SDL2 integration, virtual controls, app-private storage path and Android game-data import exist.
- Indonesian activation, normal save/load persistence, lifecycle, audio and long-session stability are not yet fully verified.
- Do not repeat completed controller/layout work unless a new reproducible defect is reported.

- Audited Android memory-card storage: the runtime attempts the executable folder first, then falls back to SDL_GetPrefPath app-private storage when that folder is read-only. Memory cards are stored as `card1.mcd`, `card1_2.mcd` ... with selected bank in `card_bank.txt`.
- Fixed a concrete save-safety defect in `runtime/memcard.c`: incomplete writes are now rejected, and POSIX replacement uses atomic `rename` without deleting the previous valid save first. Windows retains its required remove-before-rename behavior. This is code-reviewed but still needs an Android device save/load and forced-close test; do not call it verified until the user tests it.

## Online prototype status — parked during Phase 1
- `server/` is a separate browser WebSocket prototype with in-memory rooms and basic presence/movement/chat.
- Input limits and automated tests have been added.
- GitHub Actions realtime server test run #2 passed.
- Prototype is not connected to the Android APK, has no persistent accounts/world and is not a public MMO service.
- Keep this work intact, but do not make it the active phase until offline single-player acceptance.

## Repo and workflow
- Repository: https://github.com/nurohmanalihaikal-afk/HMBTN-ReFarmed
- Active branch: `android-port-from-main`
- User works from Android phone using GitHub Codespaces in Chrome.
- Test device: POCO X7 Pro, Android 16.
- Before each session: read this file and `docs/ONLINE_MASS_MULTIPLAYER_PLAN.md`; inspect the actual current repo state before editing.
- Continue from the latest commit. Do not restart setup or redo completed work.
- Never commit or publicly distribute disc images, generated copyrighted game source, game data packs or APKs containing proprietary game data.

## Immediate next task
Audit Android save path and memory-card lifecycle in the current code, then document exact expected save location and a simple device verification procedure. Do not change gameplay or networking until this audit identifies a concrete defect.

## Working discipline
- One phase at a time; offline single-player first, MMO second.
- One actionable step at a time for the user's Android-only workflow.
- No APK rebuild/download unless a code change requires it.
- Never say a feature is complete until the user has tested it on device or an automated test verifies it.
- Keep small commits and record test evidence, known limitations, and next action.
