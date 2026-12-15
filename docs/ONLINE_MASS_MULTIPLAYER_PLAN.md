# Online Mass Multiplayer — implementation plan

## Product target

The Android port is the first client. The product goal is a shared online Harvest Moon: Back to Nature-inspired world where many players can meet, chat, visit shared town spaces, and manage their own farm. A successful Android APK build is only a packaging milestone; it is not multiplayer.

## Important baseline

The upstream ReFarmed co-op implementation is peer-to-peer TCP co-op for two players (host/guest, TCP port 7845). It is not a scalable MMO server. Do not label it as mass multiplayer and do not expose it as the final online mode.

## Proposed architecture

- Android game client: existing recompiled game, touch controls, account/session UI, network client.
- Backend API: account registration/login, session tokens, player profile, farm metadata, inventory persistence, moderation/admin endpoints.
- Realtime zone service: authoritative player presence, movement snapshots, chat, interaction events and room membership over WebSocket.
- Persistence: PostgreSQL for accounts/profiles/farm metadata; Redis for ephemeral presence, room membership and rate limits.
- World model: begin with a shared social town instance and private farm instances. Do not attempt to synchronize every byte of the original PlayStation RAM between many clients.
- Security: server validates movement bounds, interaction distance, item/economy changes and message rate. Never trust client-sent currency or inventory totals.

## Delivery phases

### Phase 0 — Android foundation (current)
- Build APK reproducibly.
- Fix Indonesian language selection and touch layout.
- Verify app launch, data-pack installation, save persistence and resume on physical Android devices.
- Keep the game data pack user-supplied and out of Git.

### Phase 1 — Online vertical slice
- Add a separate backend service and deployment configuration.
- Add guest account / registered account authentication.
- Add a shared test-room screen with player list, presence, movement and text chat.
- Test with 2–10 Android clients before integrating remote avatars into the BTN scene.

### Phase 2 — Shared town
- Render remote player avatars in designated town scenes.
- Add zone enter/leave, reconnect handling and server-authoritative movement.
- Add moderation tools, report/mute/block and abuse/rate protections.

### Phase 3 — Farms and persistence
- Give each account a private farm instance.
- Add visit permissions and co-op interactions.
- Persist farm changes on the server with validated transactions and backups.

### Phase 4 — Scale
- Load test increasing concurrent users (25, 50, 100, then higher).
- Add horizontal zone scaling, Redis-backed presence, observability, backups and operational alerts.
- Set a realistic concurrency target only after measured load tests.

## Acceptance criteria

- Android app opens directly into the game, with no manual file-manager workflow for normal launches.
- Indonesian text and touch controls are verified on supported Android versions.
- Two separate Android devices can log in and see each other in the same test room.
- Chat and movement recover correctly after a network interruption.
- Server, not client, owns account identity and persistent economy state.
- Concurrent-player capacity is published only after repeatable load testing.

## Non-goals for the first online milestone

- Do not claim hundreds or thousands of simultaneous users before load testing.
- Do not treat the existing two-player TCP co-op as MMO infrastructure.
- Do not put proprietary disc images, generated copyrighted game code, or the game data pack in the public repository.
