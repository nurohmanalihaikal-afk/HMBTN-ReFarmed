# HMBTN ReFarmed Android MMO — Locked Project Status

Last updated: 2026-12-17

## Primary goal — do not downgrade
Android-first online Harvest Moon world for **hundreds and ultimately thousands of concurrent real players**. Players gather together in a lively shared Mineral Town, see and interact with each other, chat and attend events/festivals. Every player has a separate persistent private farm; other players may visit only with permission. The world uses one shared global calendar/time. Town population is hybrid: real players are central, with NPCs retained for town services and ambience.

This is an MMO-scale target. It is not merely an offline Android port, a two-player co-op game, or a small 2–10-player room demo.

## Locked product requirements
- Mobile-first Android client; iOS/PC later.
- Preserve Harvest Moon BTN identity and ReFarmed gameplay.
- Indonesian language support.
- Comfortable touch controls and proportionate fullscreen image; never stretch the game image.
- Shared Mineral Town gathering areas: town square/town hall, restaurant, clinic, library, neighbors, blacksmith, beach and festival spaces.
- Real-player presence, movement, chat, interactions, social play and festivals.
- Independent persistent private farm per player, private unless permission is granted.
- One shared global calendar/time.
- Hundreds then thousands concurrent through horizontal scaling, zones/shards/instances and interest management.
- Server-authoritative state, persistent accounts/profiles/farms, moderation and anti-abuse.

## Repo and workflow
- Repository: https://github.com/nurohmanalihaikal-afk/HMBTN-ReFarmed
- Active branch: `android-port-from-main`
- User works from Android phone using GitHub Codespaces in Chrome.
- Test device: POCO X7 Pro, Android 16.
- Continue existing work; inspect repo and current state before edits.
- Never commit or publicly distribute user disc images, generated copyrighted game code, data packs or APKs containing proprietary game data.

## Verified Android baseline
- Android debug APK built, installed and launched on user's phone.
- Game reaches title, setup, inventory and gameplay.
- User confirms current virtual controls work, including analog, face buttons, L1/L2/R1/R2, Start and Select.
- User confirms fullscreen presentation improved substantially; preserve aspect ratio.
- SDL2 Android integration, virtual controls, app-private storage path and Android data import are present.
- Indonesian build activation, save persistence, lifecycle, audio and long-session stability remain to be verified.

## Latest engineering work (2026-12-17)
- Refactored `server/src/index.js` into an importable server factory so protocol behavior can be tested without auto-starting the process.
- Added baseline input protections: payload cap, sanitized/limited names and chat, bounded coordinates, movement/chat rate limits, and explicit prototype room cap.
- Added Node built-in test suite for health, two-client presence/movement/chat, and room-cap behavior (`cd server && npm test`).
- Added GitHub Actions workflow to run the server tests when server files change.
- GitHub Actions run #2 passed for commit `4abdbd242658f1d4df679a6b29bfe1ab1454edf3` (realtime server tests). The tests cover the prototype protocol only; no MMO scaling or Android game integration is claimed.
- Audited Android networking: manifest already has INTERNET permission; HMBTNActivity extends SDLActivity; no existing WebSocket/SDL_net/libcurl client was found. Selected an OkHttp Java WebSocket bridge called through JNI, with native-thread event queue. See `docs/ANDROID_NETWORK_INTEGRATION.md`.

## Actual multiplayer baseline
- `server/` is only a browser-based WebSocket prototype with in-memory rooms, simple presence/movement/chat.
- It is not integrated into the Android game runtime, has no persistent accounts/world, and is not publicly deployed.
- Existing upstream TCP co-op is two-player host/guest only and is not the MMO architecture.
- No real multiplayer inside the BTN scene and no hundreds/thousands capacity have yet been demonstrated.

## Agreed sequence
1. Cloud setup and repository audit.
2. Audit/preserve ReFarmed runtime and build pipeline.
3. Android native foundation.
4. Backend accounts, profiles, persistence and shared global calendar/time.
5. Realtime multiplayer integrated into the actual Android game.
6. Shared Mineral Town with real-player avatars, presence, movement, chat and interactions.
7. Private farms, permissions, visits and persistent farm state.
8. Hybrid NPCs, town services and social interactions.
9. Festivals and shared global events.
10. Horizontal scaling with zones/shards, interest management, regional deployment, monitoring and load tests for hundreds then thousands concurrent.

## Immediate engineering focus
Build the actual MMO foundation, not another standalone browser demo: audit the current server prototype and game networking interfaces, then define the authoritative backend protocol and integration path into the native game. Preserve the user's Android-only workflow with one clear step at a time.

## Working discipline
- Treat `docs/ONLINE_MASS_MULTIPLAYER_PLAN.md` as the detailed locked product specification.
- Read this status and MMO plan before every new work session or major change.
- Never claim a milestone is complete until it is built, deployed where applicable, and verified on real devices.
- Keep small commits, test each meaningful change, and distinguish prototype from production.
