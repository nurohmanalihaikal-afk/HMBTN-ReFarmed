# HMBTN Realtime Server — early multiplayer prototype

This service is an isolated networking foundation. It is **not yet connected to the Android game runtime and is not an MMO deployment**.

## Run

Requires Node.js 20 or newer.

```sh
cd server
npm install
npm test
npm start
```

Prototype limits can be tuned with `MAX_PLAYERS_PER_ROOM`, `MAX_ROOMS`, `MAX_CONNECTIONS`, and `INTEREST_RADIUS` (default 1,200 generic world units). Raising them does not make this single-process prototype production-ready.

Set `PORT` to change the listening port. The browser test client is served at `/`, health is available at `/health`, the registered public-zone directory is available at `/world/zones`, and WebSocket uses the same port.

## PostgreSQL persistence foundation

The server now includes a PostgreSQL driver, a migration runner, and a persistence boundary for account creation, stable player profiles, private farms, wallets, durable sessions and shared world-clock reads.

Configure a PostgreSQL database explicitly, then run:

```sh
cd server
npm install
DATABASE_URL='postgresql://USER:PASSWORD@HOST:5432/DBNAME' npm run migrate
```

For a TLS-required database, also set `DATABASE_SSL=1`; certificate verification remains enabled. The migration runner takes a PostgreSQL advisory lock, applies numbered SQL migrations in order, records each migration in `schema_migrations`, and rolls back a failed migration. It refuses to run without `DATABASE_URL`.

The store is a persistence layer, not a complete account API. Public registration/login routes, password hashing policy, email verification, abuse controls, production secret management, deployment configuration and a real-database integration test still need to be implemented before opening account creation to players. Do not put production credentials in the repository or commit a populated `.env` file.

## Current WebSocket protocol

1. Server sends `{ "type":"connected", "playerId":"...", "protocol":1 }`.
2. Every client message must include `protocol: 1`; unversioned or unsupported versions are rejected.\n3. Join accepts only registered public zone IDs (`town/plaza`, `town/beach`, `town/clinic`, `town/blacksmith`, `town/festival`); arbitrary client-created room IDs are rejected. Legacy `town` and `mineral-town` aliases remain for tests.
4. Join: `{ "protocol":1, "type":"join", "zoneId":"town/plaza", "name":"Farmer" }`.
5. Move: `{ "protocol":1, "type":"move", "inputSequence":1, "x":12, "y":8, "direction":"right" }`. `inputSequence` must increase for each accepted movement update.
6. Chat: `{ "protocol":1, "type":"chat", "text":"Hello!" }`.
7. Keepalive: `{ "protocol":1, "type":"ping", "at":123 }`.

Events include `joined`, `player_joined`, `player_left`, `player_moved`, `chat`, `pong` and `error`.

## Session identity scaffold

`src/session-registry.js` provides an isolated in-memory primitive for issuing opaque bearer tokens bound to an `accountId` and stable `playerId`, resolving expiry, revoking one session, and revoking all sessions for a farmer. Only a SHA-256 digest of each token is retained in memory. The registry does not authenticate credentials, create accounts, or persist sessions across restarts. Its caller must obtain the account/player identity from a trusted authentication layer; never pass through a client-supplied `playerId` as proof of ownership. Do not deploy this in-memory registry as production session storage. `createAppServer({ requireSession: true, sessionRegistry })` can enforce a resolved session token on each join; in that mode the server derives `playerId` from the session, ignores client-supplied identity, rejects duplicate live farmer connections, and permits reconnect with the same stable farmer ID after the prior socket closes. This is an injectable integration seam for a trusted login layer, not a public login endpoint. The default browser prototype remains in legacy unauthenticated mode.

## Durable MMO schema (reference migration)\n\n`migrations/001_initial_mmo_schema.sql` defines the first PostgreSQL persistence contract for accounts, stable player profiles, hashed/revocable sessions, one private farm per player, permission-based farm access, versioned save snapshots, wallet ledger/idempotency, shared world clocks/events, and social edges. IDs are application-generated UUIDs; the migration requires no PostgreSQL extension. It is a schema artifact only: the migration runner and PostgreSQL driver are now present, but no live database, backups, or restore workflow is configured. The in-memory session registry remains the active prototype implementation. Before production use, add transactional service methods, migration execution in a disposable database, concurrency tests, backup/restore drills, and a threat-model review.\n\n## Safety baseline added

- Message payload capped at 8 KiB.
- Player movement uses prototype proximity interest filtering: only nearby peers receive movement updates; entering/leaving the configured radius emits visibility events. The radius is generic until mapped to actual BTN scene coordinates.\n- Outbound WebSocket queues are bounded: a client buffered above 256 KiB is disconnected with code `1013` instead of allowing unbounded per-client backlog.
- Every client message is protocol-versioned; unsupported versions are rejected before state changes.
- Player names and chat text are length-limited and control characters are removed.
- Movement coordinates are checked for finite values and bounded range.
- Movement updates are rate-limited to 25 accepted updates/second per client and require a strictly increasing non-negative `inputSequence`; missing, duplicate or stale inputs are rejected.
- Chat is rate-limited to 5 messages per 5-second window per client.
- Each prototype room is capped at 32 players by default (configurable, hard maximum 128).
- The process is capped at 256 active rooms by default (configurable, hard maximum 1,024).
- The process has a configurable connection safety ceiling (default 2,000, hard maximum 10,000); excess sockets receive `SERVER_BUSY` and are closed.
- `/health` reports live connection count and configured process ceiling; these are diagnostics, not capacity guarantees.
- A rejected room switch leaves the player in their existing room; capacity checks happen before membership changes. A successful public-zone transition removes old-zone presence and returns an authoritative snapshot for the destination zone.
- `npm test` runs automated tests for health, two-client presence/movement/chat, protocol validation, room limits, failed room-switch preservation process connection admission slow-consumer backpressure and proximity interest filtering.

These are baseline protections, not production anti-cheat or a claim of MMO scalability.

## Browser test client

Open the server root URL on two devices, enter the same room name, and press **Masuk**. It demonstrates room presence, movement synchronization and chat. It does not control the Android game or display remote avatars inside the BTN scene.

## Known limitations — do not misrepresent

- In-memory rooms only; restarting the process loses all sessions.
- No account authentication, database, durable player/farm saves, moderation, TLS termination or production anti-cheat.
- Coordinates are generic test coordinates, not Harvest Moon scene coordinates. Registered zone IDs are an initial routing contract, not proof that native BTN scene transitions are implemented.
- No Android WebSocket client is integrated yet.
- No remote farmer avatars are rendered in the native game. The current proximity radius uses generic test coordinates and is not yet calibrated to BTN maps.
- The prototype is single-process and capped. It is not suitable for hundreds/thousands of concurrent users.

## MMO target and next engineering work

The product target remains hundreds and ultimately thousands of concurrent real players across a shared global world. Players must be able to gather in busy shared Mineral Town areas, see and interact with other real players, and retain separate persistent private farms with permission-based visits. A shared calendar and festivals are part of the target.

Next engineering milestones:
1. Define authoritative accounts, sessions, player profiles, private-farm ownership and world-state schemas.
2. Add authentication and durable storage with migrations, backups and recovery tests.
3. Expand the registered-zone model into authoritative zone instances with entry/exit snapshots, persistence and safe handoff. Partition Mineral Town into spatial zones/instances and use proximity-based interest management; never broadcast every movement to every connected player.
4. Separate gateway, zone simulation and persistence responsibilities so realtime traffic can scale horizontally.
5. Integrate a secure Android WebSocket client and map actual BTN scenes, coordinates and remote-avatar rendering.
6. Deploy behind HTTPS/WSS and load-test progressively: 25, 50, 100, 500, 1,000 and beyond. Publish capacity only after measuring latency, memory, CPU, reconnect behavior and persistence under load.

The two-player upstream TCP co-op is not the MMO architecture. The browser prototype is not the finished online game.
