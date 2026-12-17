# HMBTN ReFarmed Android + Online Mass Multiplayer — Project Status

Last updated: 2026-12-17

## Locked primary goal
Deliver an Android-first Harvest Moon: Back to Nature ReFarmed experience with **online mass multiplayer**. A playable offline APK is a foundation, not the final product. The target is multiple people on separate Android phones sharing a persistent online world: each player has an account and a private farm/home, can meet other players in shared Mineral Town spaces, visit farms with permission, chat, and participate in shared events. Do not downgrade the goal to a single-player Android port.

## Locked product priorities
1. Android as the primary client.
2. Indonesian language support.
3. Harvest Moon identity, logo and app presentation.
4. Comfortable, reliable touch controls and proportionate fullscreen rendering (never stretch the game image).
5. Public internet server and realtime networking.
6. Multiple Android phones can join the same world and see/interact with each other.
7. Accounts/player identity, private farms/homes, shared Mineral Town, chat and events.
8. Scale capacity progressively based on real load tests; do not promise hundreds/thousands before measured tests.

## Repository and workflow
- Repository: https://github.com/nurohmanalihaikal-afk/HMBTN-ReFarmed
- Working branch: `android-port-from-main`
- User develops from an Android phone using GitHub Codespaces through Chrome.
- Test device: POCO X7 Pro, Android 16.
- Keep changes incremental and reviewable. Do not recreate the repository or restart completed work.
- Never commit or publicly distribute the user's disc image, generated copyrighted game code, game data pack, or APK containing copyrighted game data.

## Verified Android baseline
- Android debug APK has been built, installed and launched on the user's phone.
- Game reaches title, setup, inventory and normal gameplay.
- User confirms current virtual controls respond, including movement, face buttons, shoulder buttons, Start and Select.
- Fullscreen presentation has been improved and the user confirmed it looks substantially better. Preserve aspect ratio; no forced stretching.
- SDL2 Android integration, touch overlay, app-private data/save path and Android data import work have been added.
- Indonesian translation packaging and actual activation remain to be verified.
- Save persistence, lifecycle, audio and long-session stability remain to be verified.

## Multiplayer baseline — important distinction
- `server/` contains an early Node.js + WebSocket browser test prototype with in-memory rooms, basic movement presence and chat.
- The prototype is **not connected to the Android APK** and does not render remote farmers inside the BTN game scene.
- Existing upstream ReFarmed TCP co-op is host/guest for two players only. It is not mass multiplayer infrastructure.
- Never describe either prototype as a completed MMO or claim a public server is deployed.

## Locked implementation roadmap
### Phase A — Android foundation (substantially achieved; close remaining gaps)
- Keep Android APK build reproducible.
- Verify Indonesian language and app identity.
- Verify data installation, save/load persistence, resume, audio and stability.
- Only revisit viewport/touch UI when device testing identifies a real defect.

### Phase B — Online vertical slice (next active phase)
- Harden the Node.js realtime server and add automated protocol tests.
- Deploy a reachable internet server behind HTTPS/WSS.
- Add identity/authentication and persistent player profiles.
- Integrate a WebSocket client into the Android native app.
- First acceptance test: at least two separate Android phones log in to the same test room and see each other's presence, movement and chat. Recover cleanly after network interruption.

### Phase C — Shared Mineral Town
- Map network zones to actual game scenes.
- Render remote player avatars in designated town scenes.
- Add authoritative movement, zone enter/leave, reconnect, moderation, mute/block/report and anti-abuse controls.

### Phase D — Private farms and shared gameplay
- Give each account a persistent private farm/home.
- Add farm visit permissions, shared activities and events.
- Persist farm/inventory/economy changes with server validation; never trust client-supplied currency or inventory totals.

### Phase E — Scale
- Load-test 25, 50, 100 concurrent players and increase only when measurements support it.
- Add horizontal zone scaling, Redis-backed presence, PostgreSQL persistence, observability, backups and operational alerts.
- Publish realistic concurrency limits only after repeatable load testing.

## Working rules
- The primary success criterion is real multiplayer inside the game across separate phones, not just a browser demo.
- Do not spend time polishing already accepted Android controls/fullscreen unless a new defect is reported.
- Do not confuse code committed, server deployed, APK built, and behavior verified on real devices.
- Give the phone-only user one clear next action at a time with exact paths/commands.
