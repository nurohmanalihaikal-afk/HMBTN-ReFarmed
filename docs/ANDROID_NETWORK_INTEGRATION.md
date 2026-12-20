# Android Multiplayer Network Integration — Engineering Status

Last verified against branch `android-port-from-main` on 2026-12-20.

## Implemented Android client path

- `HMBTNNetwork` uses OkHttp WebSocket over WSS, protocol version 1, authenticated session tokens, zone IDs, movement sequence numbers, chat, and server presence events.
- The client marks the connection ready only after the server returns `joined`. It maintains an ID-keyed roster from the authoritative join snapshot and subsequent join/enter/move/cosmetics/leave events.
- `HMBTNActivity` polls the visible roster every 200 ms after join and passes a bounded binary snapshot through JNI. Disconnect, failure, and reconnect clear the native roster.
- Each 68-byte native player record contains ID (36 bytes), UTF-8 display name (20 bytes), X/Z coordinates, direction, outfit, hat, and server-verified owner flag. JNI validates the packet size and publishes it to the mutex-protected native roster.
- Primary-player world position is sampled at VBlank for the primary machine only. JNI exposes stable `[mapId, worldX, worldZ]` samples; Android sends movement only when the caller provides the verified map ID expected for the selected zone. Without that mapping, movement remains deliberately disabled.
- The native `remote_players` module validates and stores up to 64 remote-player records behind a mutex.
- The renderer in `runtime/p2.c` is hooked at the BTN player-draw routine. It draws up to 16 remote farmers by reusing the game's player draw routine, ground-height query, and reserved P2 GPU slots, then restores local player RAM, animation RAM, GPU slot data and CPU state.
- Network direction values are mapped to the BTN facing enum before each remote draw.
- Remote nameplate drawing is implemented after each remote avatar draw. It uses the avatar's projected sprite anchor, the localized game-font decoder, and the existing GPU sprite-tag path. Server-verified owners receive a red `OWNER GM` label; the display name is drawn beneath it.

## Known visual and gameplay limitations

- Remote farmers currently reuse the local farmer's appearance and animation state. Per-account clothing, hair, gender/body appearance and independent animation timing are not synchronized.
- Nameplate code is present and connected to the Java/JNI/native roster path, but actual on-screen placement, legibility, occlusion, and rendering on physical Android devices have not yet been verified.
- Remote players do not have authoritative collision, interaction, trade, inventory or economy behavior yet.
- Renderer draw order, scene-specific map coordinate calibration and full visual behavior have not been confirmed in a live two-device gameplay test.
- Movement transmission is intentionally gated by a verified BTN map-ID-to-zone mapping. Do not guess map IDs or send farm/interior coordinates into a public town zone.
- The native roster holds up to 64 entries; Java orders those entries nearest-first and the current renderer draws at most the first 16 each frame to bound rendering work.

## Verification

- Runtime unit tests include `remote_players_test` for packet validation and thread-safe snapshot storage.
- The Android NDK smoke workflow compiles Android native libraries and Java sources.
- The runtime workflow compiles the SDL frontend translation unit.
- The server's `npm test` suite includes a 100-WebSocket-client functional test for same-zone presence and movement fanout. This is not a physical-device test or a load/capacity benchmark.
- The latest recorded Runtime Tests and Android NDK compile-smoke workflows passed on 2026-12-20. The Android workflow uses non-game link stubs; it is not proof of a complete game-linked APK.
- A successful CI compile proves build compatibility only. It does not prove visual correctness or end-to-end behavior on Android hardware.

## Required next tests

1. Produce a complete game-linked Android build using the required private game data without committing that data to the public repository.
2. Install the same build on two physical Android devices.
3. Connect both to the same deployed WSS endpoint and authenticated zone.
4. Verify that each device receives the other farmer's roster record and draws the remote model and nameplate at the correct screen position.
5. Walk in four directions and verify facing, scene boundaries, enter/leave interest events, and reconnect cleanup.
6. Repeat in more than one town scene after a verified map-ID-to-zone table exists.

## MMO architecture constraints

The Node.js service remains an early single-process prototype. Its room, connection and interest-radius limits are guardrails, not measured capacity. The 100-client test is functional coverage only. Production MMO deployment still requires durable shared sessions, horizontally partitioned zone workers, reconnect handoff, production TLS, observability, moderation, anti-cheat, persistence integration and staged load testing across many devices.
