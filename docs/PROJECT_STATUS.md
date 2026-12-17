# HMBTN ReFarmed Android — Locked Project Status

Last updated: 2026-12-17

Latest verified build update (CI, 2026-12-17): commit `1b5aeabb164876b49edbc85d6bb5390365d983e4` passed Runtime Tests (run `50069682370`) and Android NDK compile smoke test (run `50069682349`). The NDK job successfully built both `arm64-v8a` and `armeabi-v7a` native targets and completed Java compilation (`BUILD SUCCESSFUL`). This workflow uses non-game link stubs and is a compile/link smoke test only; it does not produce a playable APK. Separately, the user previously built and ran a local debug APK in Codespaces and on the POCO X7 Pro. The R1/R2 HUD placement and touch response still need confirmation on the device after rebuilding with the HUD correction.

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
3. Complete a structured progression playthrough: character setup, farm naming, first day, daily routine, planting, watering, harvesting, shipping, sleep/day advance, stamina/money progression, seasons and calendar.
4. Verify town progression and content: NPC schedules/dialogue variation, relationship progression, shop stock/prices, tool use/upgrades, festivals and seasonal events. The user has confirmed that basic tools, shops, audio and NPC interactions already work; do not retest these from zero—test their depth and progression.
5. Test app lifecycle and persistence boundaries: force-close/relaunch save recovery, background/resume, screen lock/unlock, interruptions, audio pause/resume, orientation lock, and no save corruption. Basic in-game save/load has been confirmed by the user; cross-relaunch persistence remains a separate check.
6. Test touch usability only for any remaining issues: inventory/item selection, dialogue and shop navigation, hold/tap behavior and simultaneous virtual controls. Do not redo the already confirmed controller setup or invent unsupported drag-and-drop mechanics.
7. Check rendering quality/performance, frame pacing, thermal behavior, long play sessions and crash recovery; audio is already confirmed working, so focus on interruptions, channel behavior and stability rather than basic playback.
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
- User confirms in-game save and load work.
- User confirms tools, shops, audio playback and basic NPC interaction work in the current solo game.
- Screenshots supplied 2026-12-17 visibly confirm Indonesian dialogue, NPC conversations, blacksmith/shop scenes and shop item/price menus. This verifies those displayed screens, not every text string in the game.
- Screenshot review found a concrete UI issue: the upper-right R1/R2 touch buttons overlap the in-game clock/date/weather HUD in town/shop scenes. This should be fixed without moving or shrinking the already working left analog and face-button cluster.
- User-tested on POCO X7 Pro: force-closing the game and reopening it preserved the game state/progress in the tested session. Treat this as a successful device-level force-close/relaunch persistence check for that scenario, not proof against every interruption or storage failure.
- Remaining lifecycle checks: background/resume, screen lock/unlock, interruptions, audio pause/resume, and repeated/long-session recovery. Progression depth, full localization coverage and long-session stability remain unverified.
- Do not repeat completed controller/layout work unless a new reproducible defect is reported.

- Audited Android memory-card storage: the runtime attempts the executable folder first, then falls back to SDL_GetPrefPath app-private storage when that folder is read-only. Memory cards are stored as `card1.mcd`, `card1_2.mcd` ... with selected bank in `card_bank.txt`.
- Fixed a concrete save-safety defect in `runtime/memcard.c`: incomplete writes are now rejected, and POSIX replacement uses atomic `rename` without deleting the previous valid save first. Windows retains its required remove-before-rename behavior. User has since confirmed in-game save/load works; forced-close/relaunch persistence and failure recovery still need separate verification.
- Strengthened memory-card durability in commit `044ba27`: after writing the temporary 128 KiB image, the runtime now calls `fflush` and then `fsync` on POSIX/Android or `_commit` on Windows before closing and replacing the previous image. Any sync failure leaves the card dirty and prevents replacement. Commit `0500cdb` adds a regression guard to `tools/run_tests.py`; GitHub Actions run `50032227277` is pending at the time of this update. This is a source-level durability improvement, not proof against every device/filesystem failure.

## Offline progression code audit (source review; not a playthrough)
- Reviewed the shipping-bin implementation in `runtime/shipbin.c`: it tracks up to 24 displayed item stacks separately from the game's actual sale totals; shipped items still use the game's own shipping routine when added through the cabinet UI. A gold-total mismatch invalidates the display list so external sales, day payout, diary restore or save-state changes are not misrepresented. This review is not evidence of a full harvest-to-cash gameplay test.
- Reviewed the friendship page in `runtime/friends.c`: it reads the game's per-person friendship and daily talk/gift flags, and draws a town roster page. The source review does not prove that every NPC schedule, gift response, heart threshold or marriage event progresses correctly in play.
- Reviewed the expanded fridge in `runtime/fridge.c`: its extra 64 slots and TV-shopping delivery are gated by the option and kitchen state; delivery is routed through the game's existing Zack event path. Ordering cadence, delivery timing and persistence still require gameplay verification.
- Reviewed greenhouse field addressing in `runtime/greenhouse.c` and farm building stages in `runtime/farmmix.c` / `runtime/buildorder.c`: these are memory-layout-sensitive extensions to the original game's field/building systems. No changes were made to these systems during this audit because correctness depends on actual game data and playtesting.
- These source reviews are deliberately not presented as proof of seasonal progression, harvest quality, shipping payouts, festivals or NPC relationship milestones. The remaining evidence must come from a real offline playthrough using the user's own game data.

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

## Engineering/CI additions
- Added `.github/workflows/runtime-tests.yml` (commit `df21986`) to run `python3 tools/run_tests.py` and compile `runtime/platform_sdl.c` against SDL2 on pushes and pull requests to `android-port-from-main`.
- `tools/run_tests.py` now checks that every SDL function called by `platform_sdl.c` is present in both the dynamic-loader registration and macro mapping. The audit caught five missing SDL loader entries; commit `032da07` added them.
- Added `touch_layout_consistent()` to `tools/run_tests.py` (commits `9f7fffa`, `c67b43c`) to guard the shared R1/R2 drawing and hit-test geometry. This is a source-level regression guard, not a substitute for on-device touch testing.
- CI run for `d4972d9` completed its runtime unit-test step successfully, but its SDL frontend compile initially failed because the workflow omitted SDL2 include flags. Commit `0cbcdba` corrected this. CI run `50024251611` for `4a03885` then passed both the complete runtime test suite and SDL frontend compilation. CI run `50024303803` for `75f1b7d` also passed both steps. The compiler reports non-fatal existing warnings in `platform_sdl.c` (unused variables and possible screenshot-path truncation); warnings do not fail this workflow.
- Extended the memory-card filesystem test (`408572d`) to retry a previously failed flush after removing the blocking destination directory, then verify the recovered card image header. This checks that a failed replacement leaves the card dirty and recoverable on POSIX/Android; Windows retains its separate replacement behavior.
- Added a memory-card replacement-failure regression case in `runtime/tests/memcard_fs_test.c` (commits `852dcc4`, `bda1882`): when a destination cannot be replaced, an existing sentinel file must remain and the temporary file must be cleaned up. This case passed in CI run `50024251611` and subsequent run `50024303803`.
- Tightened the screenshot fallback path construction in `runtime/platform_sdl.c` (commit `627ba2b`) to bound the user-directory prefix before appending `/screenshots`, eliminating the compiler's possible-truncation warning without changing screenshot naming or location policy. The updated SDL frontend compiled successfully in CI run `50025766889` (commit `85b1a97`).
- Added `.github/workflows/android-java.yml` to compile the Android app's Java sources against Android SDK 35 and the pinned SDL2 Java submodule using JDK 17/Gradle 8.9. This intentionally stops at `compileDebugJavaWithJavac`: it does not need or upload the user's private game disc, generated game code, PAK, or APK. Its first run is pending; it does not yet prove a full native APK build.
- Startup failure handling was tightened after source review: if bundled PAK installation or verification fails, `HMBTNActivity` now finishes before the SDL activity can resume native gameplay (`23ae072`). A source-level regression guard was added to `tools/run_tests.py` (`365238f`). This prevents the app from continuing into gameplay with missing or corrupt game data; the next CI run must validate the guard and Java compile.
- Android bundled game-data installation now verifies the PAK by SHA-256, fsyncs the temporary copy, and preserves/restores the previous valid pack around replacement (`ff85cbd`, formatted in `1e25d29`). A follow-up audit found that startup could delete a recovery backup before checking whether the installed PAK was valid. Commit `bf2d856` moves backup cleanup after successful hash verification and restores a backup before retrying a failed installation; commit `7d28a30` adds a source-level regression guard to the runtime test runner. The Android Java sources and SDL2 Java submodule compiled successfully in CI run `50025766868` (commit `85b1a97`); this is Java compilation only, not a full NDK APK build or device test.

## Immediate next task
Implemented the Android HUD-overlap correction in `runtime/platform_sdl.c` (commit `58fe84d`): moved only R1/R2 below the upper-right HUD. Follow-up commit `df3cf73` extracted a shared `touch_shoulder_rects()` geometry helper, so rendered button rectangles and touch hitboxes now use exactly the same coordinates; left L1/L2, analog stick, face buttons, and Start/Select remain unchanged. Source-level checks passed and the user has now completed a successful APK rebuild after resolving the Vulkan renderer C++ compile error. The rebuilt APK still needs on-device confirmation on the user's POCO X7 Pro: confirm HUD visibility and R1/R2 touch response before claiming the correction complete. Then continue offline solo acceptance testing: full farming/day progression, seasonal calendar/festivals and NPC relationship/schedule progression. In parallel, check Indonesian localization coverage and save persistence after force-close/relaunch. Do not restart basic tool/shop/audio/NPC/controller checks, and do not activate networking.

## Working discipline
- One phase at a time; offline single-player first, MMO second.
- One actionable step at a time for the user's Android-only workflow.
- No APK rebuild/download unless a code change requires it.
- Never say a feature is complete until the user has tested it on device or an automated test verifies it.
- Keep small commits and record test evidence, known limitations, and next action.

## User device verification update (2026-12-17)

The user reports that on the POCO X7 Pro they force-closed the game and reopened it; the game reopened safely and the tested progress remained available. This closes the previously open basic force-close/relaunch check for that test scenario. It does not establish resilience to every crash, power loss, filesystem failure, or long-session condition.

## Memory-card integrity hardening — in progress (2026-12-17)

Recent source changes on `android-port-from-main`:
- Flush temporary card images with `fflush` plus platform sync (`fsync` on POSIX, `_commit` on Windows) before replacement.
- Preserve truncated/invalid existing card images under a unique `.corrupt[.N]` recovery name before formatting a replacement.
- Refuse to initialize a card if an existing file cannot be inspected for a reason other than `ENOENT`.
- Validate slot indices, null/empty paths, and path length before touching card state.
- Check read and close errors before accepting an existing card image.
- Avoid choosing an already-used recovery filename; regression coverage checks that a prior recovery image is retained.

Important limitations:
- Windows replacement uses `MoveFileExA` with `MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH`, avoiding the former remove-then-rename gap.
- POSIX replacement syncs the containing directory after rename; a directory-sync failure leaves the card dirty so a later flush can retry.
- Filesystem regression coverage now includes failed replacement, preservation of the previous destination, retry after a failed flush, invalid slot access, failed-load backing-path retention, and non-overwriting recovery filenames. These tests exercise concrete failure paths, though they are not exhaustive power-loss fault injection.
- GitHub Actions run `50035988929` for commit `d71e378` passed the runtime test suite. Android Java compile run `50035988925` also passed. This is not a full native NDK APK build or a physical-device test.


## Memory-card integrity validation update (2026-12-17)

- Runtime tests passed on commit `d71e378` in GitHub Actions run `50035988929`.
- Android Java compilation passed on the same commit in run `50035988925`.
- The memory-card durability changes are now source-tested and CI-validated for the covered cases. They are not a claim of complete power-loss immunity or final offline-game acceptance.
- Remaining device-side validation is a fresh APK build followed by save/load testing on the POCO X7 Pro, including a normal save, force-close/relaunch, and a subsequent save after reload.


## Latest CI verification — 2026-12-17

- Branch: `android-port-from-main`; verified head commit: `24a52b77df1012622de7a5f6a9e2579b10e954d5`. The protected `main` branch was not changed.
- Runtime Tests run `50068637205`: success. The suite reported all source guards and runtime checks passing, including SDL dynamic-loader coverage, shared shoulder-button geometry, memory-card durability, game-state snapshot coverage, shipping-bin index bounds, fridge-tab bounds, greenhouse coordinate bounds, Android installer/startup guards, POSIX scheduler wiring, 248 GTE checks, 204 GPU checks, 172 SPU checks, memory-card filesystem tests, and cooperative machine-thread handoffs. SDL frontend translation unit compilation also completed; compiler emitted non-fatal unused-variable warnings.
- Android NDK compile smoke test run `50068637171`: success. Gradle configured and built native targets for both `arm64-v8a` and `armeabi-v7a`, then completed `:app:externalNativeBuildDebug` and `:app:compileDebugJavaWithJavac`; log ended with `BUILD SUCCESSFUL`.
- CI injects non-game symbol stubs because proprietary generated game code and user game data must not be committed. Therefore this result verifies Android native compilation/linking and Java compilation for both configured ABIs, not a playable APK, full game-data link, store package, or physical-device behavior.
- No online networking was activated. Phase 1 offline solo remains active. Next acceptance work is actual in-game progression and lifecycle validation; specifically, test shipping payout/day advance and seasonal/festival/NPC progression, and obtain user confirmation of the R1/R2 HUD fix on the POCO X7 Pro.


## CI verification update — commit 1b5aeabb (2026-12-17)

- Runtime Tests run `50069682370`: success. The runtime test suite and SDL frontend translation-unit compile completed successfully. Existing unused-variable compiler warnings are non-fatal.
- Android NDK compile smoke test run `50069682349`: success. Gradle built native libraries for both `arm64-v8a` and `armeabi-v7a`, completed Android Java compilation, and reported `BUILD SUCCESSFUL` (20 actionable tasks).
- As with the prior NDK smoke test, CI creates `generated/ci_stub.c` with non-game symbols. This is native compile/link and Java compile evidence, not a playable APK or physical-device test.

## Progression audit update — 2026-12-17

- Re-read `runtime/shipbin.c` through its menu-close reconciliation path. It compares the displayed bin contents with the saved in-memory list, reverses removed items' gold/category counts, routes newly added items through the original game's shipping routine, then restores the cabinet and clears the open-menu state. This is a source audit only; the real harvest-to-payout-to-day-advance sequence remains unverified in a playthrough.
- Reviewed the day-change-related hook notes in `runtime/fixes.c`, birthday/calendar hooks in `runtime/friends.c`, and daily-care / Saturday TV-shopping state in `runtime/marks.c`. These extensions read the game's season/day/weekday state and preserve their own mod state in machine snapshots. No reproducible progression defect was established, so no speculative gameplay code was changed.
- Next acceptance evidence must come from the user's own game-data playthrough: ship a harvested item, observe the 17:00 payout, sleep, verify date/weekday/season transition, and check that the resulting money and shipped-item state persist after reload. Then inspect a known festival/birthday date and NPC relationship changes.


## CI verification update — commit c3f1079754793cc1369f486836f75457aca94af9 (2026-12-17)

- Runtime Tests run `50070834137`: success. Runtime unit tests and SDL frontend translation-unit compilation both completed successfully. Existing unused-variable warnings are non-fatal.
- Android NDK compile smoke test run `50070833999`: success. Gradle built native libraries for `arm64-v8a` and `armeabi-v7a`, completed Android Java compilation, and reported `BUILD SUCCESSFUL` (20 actionable tasks).
- This remains a compile/link smoke test with non-game symbol stubs. It does not create or validate a playable APK and does not replace on-device acceptance testing.
- The next active acceptance work remains device verification of the R1/R2 HUD correction and the offline progression chain: harvested item → shipping bin → 17:00 payout → sleep/day advance → verify money, date and shipped-item state after reload. Do not start online integration during this phase.
