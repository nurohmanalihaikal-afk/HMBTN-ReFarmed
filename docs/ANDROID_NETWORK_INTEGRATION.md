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
