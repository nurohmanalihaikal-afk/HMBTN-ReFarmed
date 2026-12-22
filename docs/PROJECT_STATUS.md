# HMBTN ReFarmed Android — Locked Project Status

Last updated: 2026-12-22

Latest branch head `79c7a72e187b1599b3c216c5dd195d5c3e9d591d` (2026-12-22), which records the source checkpoint from `661df6d6747ee3a035755eb022b4fb86547816fd`; that commit contains the local-nameplate renderer ordering and regression guard. Runtime Tests run `50926383680` and Android NDK compile smoke test run `50926383577` both passed on `79c7a72` (same runtime source as `661df6d`; the earlier runs for `661df6d` were cancelled when the documentation checkpoint was pushed). The NDK workflow uses non-game CI stubs and does not create a playable APK. The last user-reported successful local APK build was at commit `9544d2f5546391d9a95484a059d24ef1b8d95da4`; the latest nameplate changes still need an APK rebuild and on-device verification.

## Final product vision — unchanged
Android-first Harvest Moon BTN ReFarmed that eventually becomes an MMO-scale shared world for hundreds and ultimately thousands of concurrent real players. Players gather in a lively shared Mineral Town, meet and interact, chat and attend events. Each player owns a persistent private farm; visits require permission. The world has a shared global calendar/time and hybrid NPC + real-player population.

## Phase status — offline accepted; MMO backend active

The user has confirmed the offline phase is complete. Do not reopen offline completion or make it a blocker for online development. Preserve the existing Android build/runtime baseline while advancing the MMO backend.

## MMO implementation update (2026-12-18)

- Public Mineral Town directory now registers the eight agreed areas: plaza/town hall, restaurant/inn, clinic, library, blacksmith/craftspeople, beach, residents' houses and festival grounds. Legacy `town` and `mineral-town` aliases remain for compatibility.
- Private-farm API isolation is enforced: foreign farm reads return `FARM_NOT_FOUND`; access listing is empty; grant/revoke requests return `PRIVATE_FARMS_DO_NOT_ALLOW_VISITORS`.
- Realtime server tests now assert the complete public-zone directory and pass on the latest checked run.
- Android Java already contains an authenticated WSS client, roster serialization and native roster polling hooks. However, no in-game account/login UI or configuration path invokes `connectMultiplayer`; no verified BTN map-ID-to-zone table is available; and remote avatar rendering in actual BTN scenes is not yet confirmed.
- Do not claim online playability or build another APK based only on backend/documentation changes. The next blocking implementation task is a deliberate Android connection/configuration flow plus verified map-ID calibration and in-scene remote avatar rendering. A public WSS endpoint and production PostgreSQL credentials are also not configured.

## Phase 2 — MMO backend foundations (ACTIVE)

Implemented in the server branch:
- PostgreSQL schema and ordered, advisory-lock migration runner.
- Transactional account/profile/private-farm/wallet creation.
- scrypt password hashing, registration/login, opaque bearer tokens, hashed persistent sessions and logout/revocation.
- Authenticated WebSocket joins derive stable player identity from the session, not client-supplied IDs.
- Private farm load/save with optimistic revision checks, 256 KiB payload bound and immutable SHA-256-checksummed save history.
- Private-farm visitor/editor grants are disabled at the HTTP API. The PostgreSQL schema and low-level store still contain legacy `farm_access` support, but current API routes do not expose or use it; remove that unused path in a dedicated cleanup before production.
- Authenticated HTTP endpoints for account and farm operations.

Not yet complete or verified:
- No production PostgreSQL instance or deployment credentials are connected; live database migrations and real-database integration remain unverified.
- Android game runtime is not yet connected to account/auth or WebSocket services.
- Farm persistence now validates a versioned snapshot and preserves exact eight-byte BTN field records by farm/greenhouse grid coordinate. Confirmed memory locations and greenhouse expansions are documented; crop-byte semantics and a native Android exporter are still unresolved.
- No visitor or editor access is enabled. Private farms remain owner-only, as required by the locked product design.
- Shared global calendar/events, authoritative town simulation, moderation, backups/restore, distributed rate limiting, horizontal scaling and measured load capacity remain future work.

Next implementation order:
1. Connect Android authentication and WSS client to the server.
2. Trace field-record read/write routines, implement a safe native snapshot exporter, and verify round-trip preservation against in-game save/load.
3. Implement authoritative farm simulation and permission-aware co-op actions.
4. Implement shared world clock, events and authoritative town-zone instances.
5. Add gateway/zone separation, distributed infrastructure, operations and staged load tests.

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
- These source reviews were historical and are not proof of individual gameplay systems. The user subsequently accepted the offline phase; this audit is no longer an MMO blocker.

## Online MMO integration status — ACTIVE
- The user has accepted the offline single-player phase. Do not reopen offline completion as a blocker.
- Account registration/login, authenticated WSS client, session-derived player identity, local wardrobe/outfit selection, cosmetic purchase/equip APIs, remote roster serialization, JNI roster polling and server zone synchronization are present in the current development line. This does not establish a completed Android MMO.
- `R:0` in the Android diagnostic means zero remote players were received in the current zone. It must not suppress the local account nameplate.
- Current rendering focus: make the local projected nameplate execute independently of the remote roster, then validate remote avatar/outfit/hat rendering in actual BTN scenes. Preserve existing outfit, wardrobe, chat and gameplay visuals.
- The last user-reported successful APK build was at commit `9544d2f`; the current branch head `6760608` has passing CI compile/tests but still needs a user-data APK rebuild and on-device nameplate verification.
- No two-device acceptance has been demonstrated. Do not claim online playability until two separate Android devices can authenticate to the same service and see each other in the actual BTN scene.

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

## Immediate next task — local/remote nameplate rendering (2026-12-22)
- Current branch head is `661df6d6747ee3a035755eb022b4fb86547816fd`; `main` remains untouched.
- The local account name is already passed from `HMBTNActivity.nativeSetLocalName` through JNI to `p2_set_local_name`. The local renderer `p2_local_nameplate_projected()` projects the main farmer's world position and draws through the same PS1 glyph/order-table path used by remote nameplates.
- `R:0` means no remote roster entries were received. The local nameplate must still render. Keep the local nameplate call separate from, and before, `remote_players_draw()` in the `GF_FARM` main-player draw hook at `0x800CA24C`.
- Commit `661df6d` moves `p2_local_nameplate_projected(c)` ahead of `remote_players_draw(c)` in the `0x800CA24C` hook and adds a source-level guard for ordering, local-renderer independence, and JNI name/Owner initialization. CI runs `50926235783` and `50926235748` are triggered; do not call them passed until they finish successfully.
- After CI, rebuild the playable APK using the user's private game data and verify on the POCO X7 Pro with `R:0`: local display name appears above the main farmer; Owner accounts also show the red `OWNER GM` label. Check that remote avatars still render when another player is present, and that outfit/hat visuals remain unchanged.
- Do not redo wardrobe, cosmetic purchase/equip, account/server foundations, controller layout, or offline acceptance. Do not claim two-device MMO readiness until two Android devices have passed an actual in-scene test.

## Working discipline
- Offline single-player is accepted; MMO implementation is the active phase.
- Work from the latest `android-port-from-main` commit; user workflow is Android phone + GitHub Codespaces.
- No APK rebuild/download unless a code change requires it.
- Never claim renderer/online behavior is complete until the user has tested it on device; CI compile success is not gameplay proof.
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


## Android renderer regression rollback (2026-12-22)
- User reported that the first APK built after the projected local-nameplate experiment showed large black regions and torn/corrupted terrain on POCO X7 Pro; the immediately preceding Android build had normal scene rendering.
- Root-cause candidate identified in `p2_local_nameplate_projected()`: it calls the game's projection routine again through `remote_project_anchor()` from the farm draw hook. That helper restores MIPS CPU registers and HI/LO but does not preserve GTE state, so invoking it during the main scene draw can contaminate subsequent geometry projection. This is a source-level diagnosis, not yet confirmed by a post-fix device test.
- Removed the projected local-nameplate function and its farm-frame hook. Restored the established sprite-anchor path: `p2_local_nameplate()` uses the already projected sprite coordinates and GTE depth at the sprite-builder hook; remote avatar drawing remains in the farm draw hook.
- Updated the source regression guard to require the sprite-anchor path and prohibit the extra projection call. Commits: `e83200c`, `4e1023e`, `4a94cf0`, `cb134e1` (latest branch head at this checkpoint).
- Required next verification: run runtime tests, regenerate/rebuild the Android native library and APK, then retest the same farm and Mineral Town scenes on POCO X7 Pro. Do not mark the visual regression fixed until screenshots confirm terrain and fullscreen rendering are normal.


## Build failure diagnosis — stale generated Android source (2026-12-22)
- User's Codespaces Gradle build failed at link time with `undefined symbol: p2_local_nameplate_projected`, referenced by `generated/GF_FARM_003.c:5880`.
- The current tracked recompiler source no longer emits that call: `tools/recomp.py` has the farm hook restored to `p2_draw(c); remote_players_draw(c);`. The function definition was removed from `runtime/p2.c` as intended.
- `generated/` is intentionally gitignored and local to the Codespace. Running `gradle clean assembleDebug` alone does not regenerate the MIPS-to-C output, so an old generated file can retain the deleted symbol and fail the Android linker.
- Correct build order from repository root: `git pull origin android-port-from-main`; `python3 build.py --clean --pak --lang id` (regenerates translated game C sources and data pack using the user's own game files); then `cd android && gradle --no-daemon --max-workers=1 clean assembleDebug`.
- This is a stale-generated-source build failure, not evidence that the renderer rollback itself failed. Rebuild and device visual verification are still pending.


## Emergency visual-isolation rollback (2026-12-22)
- After the user rebuilt the APK with the projected nameplate removed, POCO X7 Pro still showed a severely undersized/cropped game viewport and black surrounding area. Therefore the earlier GTE-state hypothesis was not sufficient to explain the remaining visual defect.
- The sprite-anchor local nameplate call had been reintroduced during the prior rollback. It is now also disabled: `tools/recomp.py` no longer injects either `p2_local_nameplate()` or `p2_local_nameplate_projected()` into game draw hooks. The local authenticated display name and Owner flag still flow through JNI, but local nameplate rendering is intentionally deferred.
- Remote avatar rendering hook `remote_players_draw(c)`, account/session, wardrobe and chat code are preserved. This isolates scene rendering from all local nameplate GPU/order-table allocations while the Android visual regression is investigated.
- Source guard updated to fail if either local nameplate draw hook is reintroduced before visual recovery.
- Commits: `894d3337` (remove sprite-anchor nameplate injection), `d0a491d6` (guard). Requires regeneration via `python3 build.py --clean --pak --lang id`, then Android clean assemble, and on-device test. This is a diagnostic isolation step, not a confirmed visual fix.
