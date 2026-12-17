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

Set `PORT` to change the listening port. The browser test client is served at `/`, health is available at `/health`, and WebSocket uses the same port.

## Current WebSocket protocol

1. Server sends `{ "type":"connected", "playerId":"...", "protocol":1 }`.
2. Every client message must include `protocol: 1`; unversioned or unsupported versions are rejected.
3. Join: `{ "protocol":1, "type":"join", "room":"mineral-town", "name":"Farmer" }`.
4. Move: `{ "protocol":1, "type":"move", "x":12, "y":8, "direction":"right" }`.
5. Chat: `{ "protocol":1, "type":"chat", "text":"Hello!" }`.
6. Keepalive: `{ "protocol":1, "type":"ping", "at":123 }`.

Events include `joined`, `player_joined`, `player_left`, `player_moved`, `chat`, `pong` and `error`.

## Safety baseline added

- Message payload capped at 8 KiB.
- Every client message is protocol-versioned; unsupported versions are rejected before state changes.
- Player names and chat text are length-limited and control characters are removed.
- Movement coordinates are checked for finite values and bounded range.
- Movement updates are rate-limited to 25 accepted updates/second per client.
- Chat is rate-limited to 5 messages per 5-second window per client.
- The prototype room cap is configurable (default 32, hard maximum 128) to avoid unbounded in-memory rooms.
- `npm test` runs automated tests for health, two-client presence/movement/chat and room-cap behavior.

These are baseline protections, not production anti-cheat or a claim of MMO scalability.

## Browser test client

Open the server root URL on two devices, enter the same room name, and press **Masuk**. It demonstrates room presence, movement synchronization and chat. It does not control the Android game or display remote avatars inside the BTN scene.

## Known limitations — do not misrepresent

- In-memory rooms only; restarting the process loses all sessions.
- No account authentication, database, durable player/farm saves, moderation, TLS termination or production anti-cheat.
- Coordinates are generic test coordinates, not Harvest Moon scene coordinates.
- No Android WebSocket client is integrated yet.
- No remote farmer avatars are rendered in the native game.
- The prototype is single-process and capped. It is not suitable for hundreds/thousands of concurrent users.

## MMO target and next engineering work

The product target remains hundreds and ultimately thousands of concurrent real players across a shared global world. Players must be able to gather in busy shared Mineral Town areas, see and interact with other real players, and retain separate persistent private farms with permission-based visits. A shared calendar and festivals are part of the target.

Next engineering milestones:
1. Define the authoritative account/session and world-state protocol.
2. Add persistent storage and authentication.
3. Add spatial zones and proximity-based replication (interest management), rather than broadcasting every update to every player.
4. Integrate a secure realtime client into the Android native game and map actual BTN scene/player coordinates.
5. Deploy behind HTTPS/WSS and load-test progressively: 25, 50, 100, hundreds, then thousands. Publish capacity only after measurements.

The two-player upstream TCP co-op is not the MMO architecture. The browser prototype is not the finished online game.
