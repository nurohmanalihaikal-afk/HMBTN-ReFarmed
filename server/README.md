# HMBTN Realtime Server — early multiplayer prototype

This service is an early single-process realtime prototype with an Android Java WebSocket client and native remote-farmer renderer integration on `android-port-from-main`. It is **not a production MMO deployment**; live two-device visual behavior and production capacity remain unverified.

## Run

Requires Node.js 20 or newer.

```sh
cd server
npm install
npm test
npm start
```

Prototype admission limits can be tuned with `MAX_PLAYERS_PER_ROOM` (default 128, hard ceiling 4,096), `MAX_ROOMS` (default 256, hard ceiling 1,024), `MAX_CONNECTIONS` (default 2,000, hard ceiling 10,000), and `INTEREST_RADIUS` (default 1,200 generic world units). These are guardrails, not measured capacity. Raising them does not make this single-process prototype production-ready.

Set `PORT` to change the listening port. The browser test client is served at `/`, health is available at `/health`, the registered public-zone directory is available at `/world/zones`, and WebSocket uses the same port. The zone directory lists the eight agreed public Mineral Town areas (plaza/town hall, restaurant/inn, clinic, library, blacksmith/craftspeople, beach, residents' houses and festival grounds), plus two legacy aliases. It includes live `playerCount`, configured `capacity`, and `availableSlots` for each registered zone; these are process-local prototype counts, not global/sharded population totals. The browser client refreshes the zone selector every five seconds and displays current occupancy; a zone at its configured limit is disabled for new selections.

## PostgreSQL persistence foundation

The server includes a PostgreSQL driver, a migration runner, transactional account creation, scrypt password authentication, hashed durable sessions, private-farm saves with optimistic revisions and checksummed save history, and owner-managed farm visitor/editor permissions.

Configure a PostgreSQL database explicitly, then run:

```sh
cd server
npm install
DATABASE_URL='postgresql://USER:PASSWORD@HOST:5432/DBNAME' npm run migrate
```

For a TLS-required database, also set `DATABASE_SSL=1`; certificate verification remains enabled. The migration runner takes a PostgreSQL advisory lock, applies numbered SQL migrations in order, records each migration in `schema_migrations`, and rolls back a failed migration. It refuses to run without `DATABASE_URL`.

With `DATABASE_URL` set, server startup runs migrations and enables persistent authentication. Without it, the unauthenticated browser prototype remains available; account/farm API routes return service-not-configured rather than pretending data is durable. Never put production credentials in the repository or commit a populated `.env` file.

### Account and private-farm API

All account and farm endpoints require HTTPS in deployment. Send JSON with `Content-Type: application/json` for registration/login/save requests.

- `POST /auth/register`: `{ "username":"farmer01", "email":"farmer@example.test", "password":"at-least-12-characters", "displayName":"Farmer" }`. Username is 3–32 lowercase alphanumeric/underscore characters; password length is 12–128 characters. Email is optional. Returns an opaque bearer token once.
- `POST /auth/login`: `{ "login":"farmer01", "password":"..." }`. Login accepts username or email.
- `POST /auth/logout`: `Authorization: Bearer <token>`; revokes the persistent session.
- `GET /api/farm`: returns the authenticated player's private farm and current revision.
- `PUT /api/farm`: `Authorization: Bearer <token>`, body `{ "expectedRevision":0, "farmState":{...} }`. Save uses compare-and-swap; stale revisions return HTTP 409. Farm state is capped at 256 KiB. Every successful save writes an immutable checksummed row to `player_save_revisions`.
- `GET /api/farm/<farm-uuid>`: deliberately returns `404 FARM_NOT_FOUND`; foreign farm reads are disabled because every player's farm is private.
- `GET /api/players/search?q=<prefix>`: authenticated prefix search by display name (minimum two characters, maximum 20 results). Returns only `player_id` and `display_name`, excludes the requesting player, and includes active accounts only. This is a player directory only; it does not grant farm access.
- `GET /api/farm/access`: returns an empty access list.
- `POST /api/farm/access` and `DELETE /api/farm/access`: return `403 PRIVATE_FARMS_DO_NOT_ALLOW_VISITORS`. No farm visits, visitor grants or editor grants are enabled.

### Farm snapshot schema v1

The `farmState` body is validated by `src/farm-domain.js`. Field records are lossless: each record stores the original eight BTN bytes as 16 hexadecimal characters rather than guessing the crop/growth bit layout.

```json
{
  "schemaVersion": 1,
  "calendar": { "year": 1, "season": 0, "day": 1 },
  "farmName": "My Farm",
  "money": 500,
  "buildings": {
    "coop": false, "kitchen": false, "barn": false,
    "big_house": false, "greenhouse": false
  },
  "fields": [
    { "region": "farm", "x": 12, "row": 8, "recordHex": "6701670100000000" }
  ],
  "animals": [],
  "inventory": []
}
```

Valid grid bounds are the main farm (45 × 25) and greenhouse (7 × 38, including extension rows). The exact memory map and unresolved byte semantics are documented in `docs/BTN_FARM_STATE_MAPPING.md`. The example record is illustrative only, not a claim that these bytes represent a particular crop.

The current API treats the owner as the only writer through the private-farm save endpoint; the editor role is recorded for the next in-game interaction layer and does not yet authorize mutation endpoints. Session TTL defaults to 24 hours. Registration/login have a per-process IP rate limit; production deployment still needs a shared rate limiter, email verification/recovery, observability, TLS/WSS termination, backup/restore drills, and real-PostgreSQL integration tests.

### Shared world clock

- `GET /api/world/clock` requires a valid bearer session and returns the canonical world's calendar, revision, and last update timestamp.
- The first read idempotently creates the canonical world row at year 1, season 0, day 1, minute 360 (06:00). Later reads return the already-persisted value; they do not reset or advance time.
- Server persistence exposes a revision-checked update operation. It validates year (1–9999), season (0–3), day (1–30), and minute-of-day (0–1439), then updates only when the caller's expected revision matches. A stale writer receives `WORLD_CLOCK_REVISION_CONFLICT`.
- There is deliberately no player-facing write endpoint or autonomous clock scheduler yet. The game-time rate, pause rules, sleep transition, festivals, and single-writer scheduler must be specified before time advances automatically. This prevents clients from changing the shared calendar or the server from silently inventing Harvest Moon timing rules.

## Current WebSocket protocol

1. Server sends `{ "type":"connected", "playerId":"...", "protocol":1 }`.
2. Every client message must include `protocol: 1`; unversioned or unsupported versions are rejected.\n3. Join accepts only registered public zone IDs: `town/plaza`, `town/restaurant`, `town/clinic`, `town/library`, `town/blacksmith`, `town/beach`, `town/residences`, and `town/festival`. Legacy `town` and `mineral-town` aliases remain for compatibility. Arbitrary client-created room IDs and private-farm zones are rejected.
4. Join: `{ "protocol":1, "type":"join", "zoneId":"town/plaza", "name":"Farmer" }`.
5. Move: `{ "protocol":1, "type":"move", "inputSequence":1, "x":12, "y":8, "direction":"right" }`. `inputSequence` must increase for each accepted movement update.
6. Chat: `{ "protocol":1, "type":"chat", "text":"Hello!" }`.
7. Keepalive: `{ "protocol":1, "type":"ping", "at":123 }`.

Events include `joined`, `player_joined`, `player_left`, `player_moved`, `chat`, `pong` and `error`. When authenticated WebSocket mode is configured with the world-clock store, each successful `joined` event includes a `worldClock` snapshot (world ID, calendar, revision and update timestamp). A failed clock read rejects the join before room membership changes; it does not silently substitute a client clock. This is a join-time snapshot only—live clock broadcasts and automatic time advancement are not implemented.

## Session identity scaffold

`src/session-registry.js` provides an isolated in-memory primitive for issuing opaque bearer tokens bound to an `accountId` and stable `playerId`, resolving expiry, revoking one session, and revoking all sessions for a farmer. Only a SHA-256 digest of each token is retained in memory. The registry does not authenticate credentials, create accounts, or persist sessions across restarts. Its caller must obtain the account/player identity from a trusted authentication layer; never pass through a client-supplied `playerId` as proof of ownership. Do not deploy this in-memory registry as production session storage. `createAppServer({ requireSession: true, sessionRegistry })` can enforce a resolved session token on each join; in that mode the server derives `playerId` from the session, ignores client-supplied identity, rejects duplicate live farmer connections, and permits reconnect with the same stable farmer ID after the prior socket closes. This is an injectable integration seam for a trusted login layer, not a public login endpoint. The default browser prototype remains in legacy unauthenticated mode.

## Durable MMO schema (reference migration)\n\n`migrations/001_initial_mmo_schema.sql` defines the first PostgreSQL persistence contract for accounts, stable player profiles, hashed/revocable sessions, one private farm per player, permission-based farm access, versioned save snapshots, wallet ledger/idempotency, shared world clocks/events, and social edges. IDs are application-generated UUIDs; the migration requires no PostgreSQL extension. It is a schema artifact only: the migration runner and PostgreSQL driver are now present, but no live database, backups, or restore workflow is configured. The in-memory session registry remains the active prototype implementation. Before production use, add transactional service methods, migration execution in a disposable database, concurrency tests, backup/restore drills, and a threat-model review.\n\n## Safety baseline added

- Message payload capped at 8 KiB.
- Player movement, join snapshots and presence fanout use a per-zone spatial hash plus exact proximity filtering; only nearby peers receive updates. The radius is generic until mapped to actual BTN scene coordinates.\n- Outbound WebSocket queues are bounded: a client buffered above 256 KiB is disconnected with code `1013` instead of allowing unbounded per-client backlog.
- Every client message is protocol-versioned; unsupported versions are rejected before state changes.
- Player names and chat text are length-limited and control characters are removed.
- Movement coordinates are checked for finite values and bounded range.
- Movement updates are rate-limited to 25 accepted updates/second per client and require a strictly increasing non-negative `inputSequence`; missing, duplicate or stale inputs are rejected.
- Chat is rate-limited to 5 messages per 5-second window per client and is delivered only to players inside the sender's spatial interest radius; distant players in the same large zone do not receive local chat.
- Each prototype room is capped at 128 players by default (configurable, hard maximum 4,096); capacity has not been load-tested.
- The process is capped at 256 active rooms by default (configurable, hard maximum 1,024).
- The process has a configurable connection safety ceiling (default 2,000, hard maximum 10,000); excess sockets receive `SERVER_BUSY` and are closed.
- `/health` reports live connection count and configured process ceiling; these are diagnostics, not capacity guarantees.
- A rejected room switch leaves the player in their existing room; capacity checks happen before membership changes. A successful public-zone transition removes old-zone presence and returns an authoritative snapshot for the destination zone.
- `npm test` runs automated tests for health, multi-client presence/movement/chat (including a 100-client zone fanout test), protocol validation, room limits, failed room-switch preservation, process connection admission, slow-consumer backpressure and proximity interest filtering.

These are baseline protections, not production anti-cheat or a claim of MMO scalability.

## Browser test client

Open the server root URL on two devices, enter the same room name, and press **Masuk**. It demonstrates room presence, movement synchronization and chat in a browser. It is separate from the Android game client and does not validate the native BTN renderer.

## Current implementation status — do not misrepresent

- PostgreSQL migrations, account registration/login, scrypt password verification, durable hashed sessions, logout/revocation, private-farm save/load, optimistic revisions, checksummed save history, and owner-managed access grants are implemented in the server code.
- Realtime rooms and player presence remain in-memory; restarting a process loses live room state.
- No live production database, deployment, backup/restore drill, moderation system, TLS termination or production anti-cheat has been configured or verified.
- Coordinates are generic test coordinates, not Harvest Moon scene coordinates. Registered zone IDs are an initial routing contract, not proof that native BTN scene transitions are implemented.
- Android has an authenticated OkHttp WebSocket client, sends primary-player movement snapshots only when a verified map-ID-to-zone mapping is supplied, and maintains an ID-keyed roster of nearby remote farmers. After a successful authenticated zone join, the Java client retains the server-provided shared world-clock snapshot and exposes it to the activity as JSON; this is a join-time snapshot only, not a live clock display or broadcast subscription.
- The Android activity passes a bounded binary roster through JNI into a mutex-protected native snapshot. The BTN player-draw hook now invokes the game's player renderer for up to 16 remote farmers per frame and maps server facing direction to the BTN facing enum. Remote appearance is currently cloned from the local farmer; nameplates, independent animation/costume state, collision and interactions are not implemented.
- Native renderer compilation is covered by the Android NDK smoke workflow, but the visual result has not yet been confirmed in a two-physical-device gameplay test. Coordinates and interest radius still require calibration against verified BTN maps.
- The prototype is single-process and capped. It is not suitable for hundreds/thousands of concurrent users.

## MMO target and next engineering work

The product target remains hundreds and ultimately thousands of concurrent real players across a shared global world. Players must be able to gather in busy shared Mineral Town areas, see and interact with other real players, and retain separate persistent private farms with permission-based visits. A shared calendar and festivals are part of the target.

Next engineering milestones:
1. Complete two-physical-device Android verification: authenticated WSS join, reciprocal remote avatar visibility, four-direction movement, zone enter/leave and reconnect cleanup.
2. Establish a verified BTN map-ID-to-zone directory and calibrate coordinate axes, scale, interest radius and scene transitions. Keep movement gated until each mapping is proven.
3. Synchronize per-player appearance and animation, add nameplates, and define authoritative collision and interaction behavior.
4. Map the private-farm JSON contract to actual BTN tiles, crops, livestock, buildings, inventory and time state; validate and version every domain object rather than accepting arbitrary client state.
5. Implement authoritative farm simulation and permission-aware visitor/editor interactions; currently editor grants are stored but no editor mutation API exists.
6. Add shared world clock/event scheduling and authoritative public-zone instances with safe entry/exit handoff.
7. Separate gateway, zone simulation and persistence responsibilities; add distributed session/rate-limit infrastructure and horizontal partitioning.
8. Run disposable PostgreSQL integration tests, backup/restore drills and staged load tests across many devices. Publish capacity only after measuring latency, memory, CPU, reconnect behavior and persistence under load.

The two-player upstream TCP co-op is not the MMO architecture. The browser prototype is not the finished online game.
