# Android Multiplayer Network Integration — Engineering Decision

## Audit findings

Inspected the current Android project and native runtime on 2026-12-17:

- Android entry activity is `org.hmbtn.refarmed.HMBTNActivity`, extending SDLActivity.
- The Android manifest already declares `android.permission.INTERNET`.
- Native game code is compiled from `runtime/*.c` and `runtime/*.cpp` by `android/app/src/main/jni/Android.mk`.
- The current Android Gradle module has no networking dependency.
- No existing WebSocket, SDL_net or libcurl client integration was found in the inspected runtime.
- The current Node.js WebSocket service is a separate browser test harness; it does not communicate with the native APK.

## Selected first integration approach

Use an Android Java WebSocket bridge backed by OkHttp, called from native C through JNI.

Reasons:
- OkHttp provides maintained WebSocket and TLS/WSS support.
- Android minSdk 23 is compatible with this approach.
- It avoids writing a custom WebSocket/TLS implementation in the native game.
- The Java callback can enqueue network events for safe consumption by the game thread.

## Required bridge contract

Create `org.hmbtn.refarmed.HMBTNNetwork` with a small API:
- `connect(url, accessToken)`
- `send(jsonMessage)`
- `disconnect()`
- native callbacks for connection state and incoming text frames.

Native C wrapper:
- obtains the Android activity/JNI environment through SDL's Android support;
- calls the Java bridge;
- copies callback payloads into a thread-safe queue;
- exposes queued events to the game/main thread;
- never mutates game state directly from the OkHttp callback thread.

## Protocol requirements

- Version every protocol envelope.
- Authenticate using short-lived access tokens; never trust a client-provided player ID.
- Separate account/session messages from realtime zone messages.
- Include zone/instance IDs and server-authoritative player IDs.
- Validate movement, interaction, inventory and economy changes server-side.
- Use proximity/interest filtering so each client receives nearby relevant players, not all global player updates.
- Add reconnect/backoff and explicit offline state.
- Use WSS in deployment. Do not enable cleartext HTTP/WebSocket for production.

## Integration sequence

1. Add OkHttp dependency and Java WebSocket bridge.
2. Add native JNI wrapper and thread-safe event queue.
3. Add a development-only connection test screen/log path, disabled by default in normal gameplay.
4. Add authenticated server handshake and test two Android devices against a deployed WSS endpoint.
5. Map native player movement and scene identifiers to server zone state.
6. Render remote players inside the actual BTN scene.
7. Replace prototype in-memory sessions with persistent accounts and horizontally scalable zone services.

## Explicit non-claims

A successful Java WebSocket handshake is not MMO completion. Multiplayer is only considered integrated after separate Android devices can see and interact with each other inside the actual BTN game scene. Hundreds/thousands capacity requires separate load testing across horizontally scaled zones.

## Native snapshot capture and JNI read path

Implemented on `android-port-from-main`:

1. The farm-frame hook publishes only the primary machine's field snapshot (`g_machine == 0)); the second farmer simulation cannot overwrite it.
2. Publication and reads use a mutex. JNI never reads live emulated RAM.
3. `HMBTNActivity.nativeReadFarmSnapshot()` returns a compact binary payload:
   - bytes 0–3: field count, unsigned 32-bit little-endian;
   - bytes 4–11: snapshot generation, unsigned 64-bit little-endian;
   - then 1,391 records of 11 bytes each: region, x, row, and eight raw field bytes.

This is a local native-to-Java read path only. It does not open a socket, authenticate a user, or send farm data to a server. The next network step must consume this stable payload and use the server's authenticated WebSocket protocol.


## Primary-player movement capture — first runtime bridge

Implemented on `android-port-from-main`:

- The scene-independent primary-machine VBlank hook copies the current map ID and the verified player world X/Z fields (`player + 0x100`, `player + 0x108`) into a mutex-protected snapshot. Farm-only hooks are not used for town movement. The second farmer machine and probe mode are excluded.
- JNI exposes the latest stable sample as `[mapId, worldX, worldZ]`; Java never reads live emulated RAM.
- After the authenticated WebSocket join succeeds, Android polls the snapshot at 10 Hz. Movement packets are sent only when the caller supplies a verified expected BTN map ID for the selected server zone; the legacy connect overload deliberately disables movement until that mapping exists.
- A map-ID change pauses movement transmission. This deliberately avoids sending coordinates from a different scene into the old zone until a verified map-to-zone directory and transition handshake are implemented.
- Direction is inferred from the dominant coordinate delta. Axis orientation and scale still require in-game validation against the actual scene. A verified map-ID-to-zone mapping is still required before coordinates can safely be sent into public town zones.
- This is movement input transmission only. Remote avatar rendering, authoritative collision/anti-cheat, map-to-zone transitions, and live endpoint configuration remain unfinished.


## Multi-player receive path

- Android now keeps a concurrent, ID-keyed roster of remote farmers visible in the current server interest set.
- The roster is initialized from the authoritative `joined.players` snapshot and updated by `player_joined`, `player_entered`, and `player_moved`; `player_left` removes the farmer.
- `HMBTNActivity.getVisibleMultiplayerPlayersJson()` exposes a JSON snapshot for the native scene/rendering layer. It is a data bridge, not yet an in-scene avatar renderer.
- Server integration coverage now includes 100 concurrent clients joining the same public zone and receiving movement fanout. This is a functional test, not a load/capacity benchmark.
- Current room and process limits remain prototype guardrails. Production scale requires spatially partitioned zone workers, shared presence/session infrastructure, reconnect handoff, and measured load testing.


## Server interest fanout optimization

- Public-zone movement fanout now uses a spatial hash keyed by world-coordinate cells. Each movement checks the 3×3 neighboring cells around the old and new position, then applies the exact circular interest-radius test.
- Player join/leave and movement update the spatial index; empty cells and empty zone indexes are removed.
- This reduces per-movement recipient discovery from scanning every player in the zone to inspecting nearby spatial buckets. Join snapshots still scan the room and should be optimized separately if profiling shows they are hot.
- The 100-client integration test checks same-zone presence and movement delivery. It does not establish production capacity or prove horizontal scaling.
- Do not raise the configured room cap as a substitute for zone-worker sharding and load testing.


## Native remote-player snapshot bridge

- Android serializes the current visible-player roster to a bounded little-endian packet (maximum 64 visible players).
- JNI copies the packet into a mutex-protected native snapshot. The native runtime can read stable player IDs, display names, X/Z coordinates and facing direction without touching Java objects or WebSocket threads.
- The roster is refreshed every 200 ms after authenticated zone join and cleared on disconnect.
- Native storage and packet validation are covered by `remote_players_test`.
- This completes the data path from server presence events to native runtime memory. It does **not** yet draw remote farmer models; the next milestone is connecting this snapshot to the game's scene/model renderer and validating sprite/model animation, depth ordering and collision policy.
