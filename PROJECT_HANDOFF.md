# Harvest Moon BTN ReFarmed — Project Handoff

Updated: 2026-12-27

## Purpose
This file is the durable source of truth for continuing work across ChatGPT conversations. Read it before making changes. Repository state outranks chat recollection.

## Protected workflow rules
- Never modify `main`; development baseline is `android-port-from-main`.
- Never run `git reset --hard`, `git clean`, `git checkout .`, or destructive cleanup against user work.
- Never delete/overwrite `output/`, APK backups, local/untracked assets, `AndroidManifest.xml`, launcher icon assets, or historical stashes.
- Do not merge PRs #3/#4/#5 until their dependencies and device behavior are verified.
- Do not ask the user to repeat setup or re-upload assets already in the repository.
- Do not request another APK build until a specific source correction is made and reviewed. Build success is not visual or gameplay validation.
- User's Android test device: POCO X7 Pro, 12 GB, Android 16.
- The user primarily works in Codespaces and needs concise, exact commands only when necessary.

## Repository and branch state known at handoff
Repository: `nurohmanalihaikal-afk/HMBTN-ReFarmed`

- Base development branch: `android-port-from-main`
- PR #3: `fix/independent-remote-animation` — draft, unmerged.
- PR #4: `fix/local-nameplate-post-call` — draft, unmerged, stacked on PR #3.
- PR #5: `test/remote-animation-cache` — draft, unmerged, stacked on PR #4.
- PR #5 head previously verified: `2b6a83e8162e6d628fa01d4f35ad38f384acea60`.
- Safety branch: `safety/local-android-build-2103e35`; user pushed a local safety commit (short SHA reported as `cdcdffa`). Do not assume the full SHA; resolve it from GitHub before referencing.
- Current work branch at last user screenshot: `test/remote-animation-cache`.
- The user has an untracked `output/` directory containing important APKs/backups. Preserve it.

## Important source facts verified directly on GitHub
On `test/remote-animation-cache`:
- `runtime/main.c` sets Android `g_cfg.upscale = 2`.
- Android manifest references `@drawable/ic_harvest_moon_icon` for both `android:icon` and `android:roundIcon`.
- `android/app/src/main/res/drawable/ic_harvest_moon_icon.xml` is a custom vector illustration.
- `HMBTNAuthActivity.java` draws a procedural `AnimatedFarmBackground`; it does not load `login_background.webp`.
- The path `android/app/src/main/res/drawable-nodpi/login_background.webp` was not found on this branch.
On `safety/local-android-build-2103e35`:
- `runtime/main.c` sets Android `g_cfg.upscale = 1` (not the 2x setting on PR #5).
- Manifest references `ic_harvest_moon_icon` and `ic_harvest_moon_icon_round` separately.
- Binary assets `login_background.webp`, `ic_harvest_moon_icon.webp`, and `ic_harvest_moon_icon_round.webp` exist in the safety branch, but exact image quality/content has not yet been visually inspected.
- Merely adding `login_background.webp` does not make it appear: current auth activity on both branches still uses `AnimatedFarmBackground`.
- Do not copy all files or merge the safety branch wholesale. It has a different history and broad diffs.

## Last APK/build observations from user screenshots
- User ran `python3 tools/run_tests.py` on PR #5; all reported runtime tests passed, including remote animation cache, GTE/GPU/SPU test groups.
- User ran `bash android/build-android-id.sh`; Gradle `assembleDebug` succeeded.
- APK path: `android/app/build/outputs/apk/debug/app-debug.apk`, shown as about 84 MB.
- User had backups under `output/`, including `app-debug-before-pr5.apk` and `HMBTN-ReFarmed-Android-Debug.apk`. Preserve them.
- `PAK MATCH` verified between generated PAK and Android asset.
- User installed/tested APK and reported severe visual regression: black/empty margins, game view too small/centered, touch UI disproportionate, and launcher/login visuals wrong. Do not dismiss this as a successful build.
- No verified fix or successful on-device retest exists yet.

## Required next workflow (do not skip)
1. Inspect live GitHub PR metadata and branch heads; do not rely on stale SHAs from this file.
2. Inspect safety branch commit and enumerate exact files changed relative to its actual parent.
3. Inspect actual image assets (base64 download/available image inspection) before deciding whether they are the desired visuals. Do not assume the WebP assets are correct just because they exist.
4. Compare Android layout/display settings and native render sizing between the last known-good APK/source (if recoverable from backup/repo history) and PR #5 source. Do not guess that `upscale` alone explains the display regression.
5. Keep PR #3/#4/#5 intact. Create a new integration branch from PR #5 only after selecting exact, justified visual fixes. Never cherry-pick the safety commit wholesale.
6. Ensure login image is actually wired into `HMBTNAuthActivity` if that is the approved design; do not merely add an unused asset.
7. Validate manifest launcher icon + round icon + resource names and density behavior.
8. Run source/runtime checks first. Only then build one candidate APK. Verify APK contents and source SHA.
9. Ask user for on-device test only after the candidate has passed source and build validation. Record observed results here before further changes.

## MMO project goals (not proof of current implementation)
- Shared town with sharding.
- Hybrid NPCs.
- Fully private individual farms.
- Shared time/calendar.
Do not claim these are implemented without code and runtime evidence.

## Current blocker
The latest PR #5 APK builds but fails the user's visual acceptance on-device. Visual integration is not complete. Do not declare the game finished or ask the user to repeat prior setup.